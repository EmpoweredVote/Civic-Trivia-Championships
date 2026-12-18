import { roundRectPath, drawSmoke } from '@empoweredvote/ev-ui/bobit';
import type { DrawOpts, Joints } from '@empoweredvote/ev-ui/bobit';

/**
 * CTC-only additions to the ev-ui Bobit engine (`@empoweredvote/ev-ui/bobit`).
 *
 * The rig, the loops (including the poses CTC added: bow, carryGrip, cheer, clap, dance,
 * flail, highfive, offer, ponder, splayed), BOW_CYCLE and the drawer all live in ev-ui now.
 * What stays here is what only this app uses: the brand-derived figure palette, the smoke
 * colour and timings, the trophy and the quiz card props. Nothing from ev-ui is re-exported:
 * import engine symbols from `@empoweredvote/ev-ui/bobit` directly.
 */

/**
 * The brand-derived figure palette -- 6 tones, tuned separately per theme for legibility
 * (0 teal | 1 coral | 2 gold | 3 green | 4 purple | 5 orange).
 */
export const FIG_COLORS = {
  light: ['#007D99', '#FF5740', '#B8860B', '#2E9E5B', '#7A4FD0', '#E0641C'],
  dark: ['#1DA8C6', '#FF6B52', '#FFD740', '#43D07E', '#B49BFF', '#FF9A4D'],
};

export function figColor(i: number, darkMode: boolean): string {
  const pal = darkMode ? FIG_COLORS.dark : FIG_COLORS.light;
  return pal[i % pal.length];
}

/**
 * How far apart the two carriers' inner hands must sit, in rig units, for each to land on a
 * corner of the trophy's pedestal. drawTrophy's pedestal is 12.5 units either side of centre
 * and the prop draws at TROPHY_SIZE_MULT = 2, so the pedestal spans 50 units and the trophy
 * rides the hands' midpoint.
 */
export const GRIP_HAND_SPAN_UNITS = 50;

const TROPHY_GOLD = '#FFD426';
const TROPHY_TEAL_DARK = '#59B0C4';
const TROPHY_TEAL_LIGHT = '#AAE7F5';


function quadPath(ctx: CanvasRenderingContext2D, pts: [number, number][]) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const outerA = -Math.PI / 2 + i * (2 * Math.PI / 5);
    const innerA = outerA + Math.PI / 5;
    const ox = cx + Math.cos(outerA) * r, oy = cy + Math.sin(outerA) * r;
    const ix = cx + Math.cos(innerA) * r * 0.45, iy = cy + Math.sin(innerA) * r * 0.45;
    if (i === 0) ctx.moveTo(ox, oy); else ctx.lineTo(ox, oy);
    ctx.lineTo(ix, iy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * The Civic Trivia Championship logo's own trophy — a faceted teal ribbon (two dark-teal
 * facets behind, two light-teal facets in front) under a gold star, on a two-tier gold
 * pedestal. Geometry ported directly from civic-trivia-logo-dark.svg's trophy paths
 * (right-aligned decoration, ~x:587-674 y:0-166 in the source), re-centered so x=0 is the
 * pedestal's own center and y=0 is its bottom edge, then scaled by 166 units -> ~48 raw
 * units so it sits correctly among the Bobit figures (head radius 30, standing height ~195).
 * `s` is the same raw-unit scale factor used for the figures.
 */
export function drawTrophy(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';

  // two-tier gold pedestal (wider bottom step, narrower top step)
  ctx.fillStyle = TROPHY_GOLD;
  roundRectPath(ctx, -12.5 * s, -4.4 * s, 25 * s, 4.4 * s, 0.6 * s);
  ctx.fill();
  roundRectPath(ctx, -9.9 * s, -8.76 * s, 19.8 * s, 4.36 * s, 0.6 * s);
  ctx.fill();

  // faceted ribbon body — dark-teal facets behind, light-teal facets layered in front
  ctx.fillStyle = TROPHY_TEAL_DARK;
  quadPath(ctx, [[-0.51 * s, -8.77 * s], [-0.51 * s, -36.89 * s], [-9.88 * s, -41.89 * s], [-4.05 * s, -8.77 * s]]);
  ctx.fill();
  quadPath(ctx, [[-2.38 * s, -8.70 * s], [-2.38 * s, -29.92 * s], [-10.16 * s, -33.70 * s], [-5.32 * s, -8.70 * s]]);
  ctx.fill();

  ctx.fillStyle = TROPHY_TEAL_LIGHT;
  quadPath(ctx, [[-4.05 * s, -8.70 * s], [-4.05 * s, -33.70 * s], [6.50 * s, -29.15 * s], [1.40 * s, -8.70 * s]]);
  ctx.fill();
  quadPath(ctx, [[-2.38 * s, -8.70 * s], [-2.38 * s, -25.36 * s], [7.06 * s, -22.33 * s], [2.49 * s, -8.70 * s]]);
  ctx.fill();

  // gold star on top, offset slightly left of center to match the source logo
  drawStar(ctx, -5.19 * s, -42.49 * s, 5.66 * s, TROPHY_GOLD);

  ctx.restore();
}

/** The arrival colour. Brand purple from FIG_COLORS, lightened so it reads as smoke. */
export const SMOKE_PURPLE = '#9B7BE0';

/**
 * Seconds a smoke puff and a flash live.
 *
 * ONE definition each, deliberately. Two things need these numbers and they are in different
 * layers: the director decides when an effect is removed, BobitField fades it out over its
 * life. They were separate constants that happened to agree, and had they ever drifted an
 * effect would either blink out mid-fade or linger fully transparent. They live down here
 * beside `drawSmokePuff` because that is the layer both consumers can already see.
 */
export const SMOKE_DUR = 1.0;
export const FLASH_DUR = 0.22;

/**
 * A smoke puff in a colour of the caller's choosing (SMOKE_PURPLE for arrivals).
 *
 * The geometry is the engine's own `drawSmoke` -- the same deterministic angle/radius scatter
 * the poof uses -- so the two read as one effect. Kept as a CTC name so callers do not have
 * to remember that the colour is ev-ui's trailing optional argument.
 */
export function drawSmokePuff(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  spread: number, alpha: number,
  seed: number, t: number,
  color: string,
) {
  drawSmoke(ctx, x, y, spread, alpha, seed, t, color);
}

/**
 * CTC's own ink for the poof smoke and the ground shadow. The engine's defaults moved to
 * ev-ui tokens; CTC keeps the colours it shipped with, as it keeps its figure palette.
 */
export const POOF_SMOKE = '#8A8F98';
export const SHADOW_INK = 'rgba(23,43,77,0.10)';

/**
 * A small open card held between the hands -- CTC's stand-in for the engine's book prop.
 * Drawn through the engine's `prop` hook (see `quizCardProp`), so it sits under the near arm
 * and gets a rim like the built-in props.
 */
export function drawQuizCard(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number) {
  const yellow = '#FFD426';
  const yellowDark = '#C99A00';
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = yellow;
  ctx.strokeStyle = yellowDark;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';

  // left page
  ctx.beginPath();
  ctx.moveTo(0, -3); ctx.lineTo(-17, -11); ctx.lineTo(-17, 13); ctx.lineTo(0, 20);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // right page
  ctx.beginPath();
  ctx.moveTo(0, -3); ctx.lineTo(17, -9); ctx.lineTo(17, 15); ctx.lineTo(0, 20);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // spine
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -3); ctx.lineTo(0, 20);
  ctx.stroke();

  ctx.restore();
}

type PropHook = NonNullable<DrawOpts['prop']>;

/**
 * The quiz card as an engine `prop` hook: held midway between the hands, rimmed, drawn after
 * the near arm's cut and before its fill (so the near hand overlaps the card's edge).
 */
export function quizCardProp(j: Joints, rot = -0.24): PropHook {
  const mx = (j.hR.x + j.hL.x) / 2, my = (j.hR.y + j.hL.y) / 2;
  return (g, _e, cut) => {
    cut((c) => drawQuizCard(c, mx, my, rot));
    drawQuizCard(g, mx, my, rot);
  };
}
