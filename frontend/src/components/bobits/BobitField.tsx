import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import {
  ALL_ANIMATIONS, CFG, computePose, createLayer, draw, drawShadow, drawSmoke, stillTime,
} from '@empoweredvote/ev-ui/bobit';
import type { DrawOpts, Pose } from '@empoweredvote/ev-ui/bobit';
import {
  pelvisOffset, sortByDepth, figureBounds, resolveX, resolveAnimKey,
} from './fieldGeometry';
import type { FieldFigure, FieldProp, FieldEffect } from './fieldGeometry';
import { drawCannon } from './props';
import { drawTableau } from '../../features/collection/tableau/drawTableau';
import { drawSmokePuff, SMOKE_DUR, FLASH_DUR, POOF_SMOKE, SHADOW_INK } from './rigExtras';
import { figureAtPoint } from './hitTest';
import { greetReduce, isGreeting, greetClock, greetingIds } from './greetReducer';
import type { GreetState } from './greetReducer';
import { poofReduce, POOF_IDLE, POOF_HOLD, POOF_BURST } from './poofReducer';
import type { PoofState, PoofEvent } from './poofReducer';
import {
  gestureReduce, GESTURE_IDLE, shouldSuppressContextMenu, TAP_HOVER_MS,
} from './pointerGestures';
import { armFlee, fleeAdvance, allGone } from './fleeReducer';
import { bubbleReduce } from './dialogue/bubbleReducer';
import type { BubbleState } from './dialogue/bubbleReducer';
import type { FleeState } from './fleeReducer';
import type { GestureState } from './pointerGestures';
import { useReducedMotion } from '../../hooks/useReducedMotion';

/**
 * One canvas, one clock, one rAF, for every Bobit on a screen.
 *
 * Replaces the old per-component BobitCanvas, which was fine for two figures and wrong for
 * ninety: each instance owned a canvas AND its own animation loop, so nothing shared a clock
 * and nothing could be batched. Here every figure phases off one shared `t`, and paint order
 * is by ground line so overlap reads as depth.
 *
 * The hit test also gets cheaper rather than more expensive. ev-figures.js walks fourteen
 * canvases calling getBoundingClientRect + getImageData on each; on one field it is a bounds
 * filter plus at most one scratch render.
 */

interface BobitFieldProps {
  figures: FieldFigure[];
  height: number;
  animate?: boolean;
  /**
   * Attach pointer listeners for greet and poof. Off by default -- a purely decorative field
   * must not install a document-level mousemove handler.
   */
  interactive?: boolean;
  /** Left-click on a figure. Uses the same ink test as hover, so clicks land on ink only. */
  onFigureClick?: (figure: FieldFigure) => void;
  /** Speech bubbles to show, keyed by figure id. Lifetimes are managed by the field. */
  bubbles?: Record<string, string>;
  /**
   * Bump to force a repaint of a STATIC field (reduced motion, or `animate={false}`).
   *
   * A running field repaints every frame and ignores this. A static one paints exactly once,
   * from an effect that React runs BEFORE the parent's own effects -- so whatever the parent
   * seeds afterwards, or grants later in the match, would never be drawn. `figuresFor` cannot
   * signal this itself: it is a memoised callback whose identity deliberately does not change
   * when the figures behind it do.
   */
  repaintKey?: number;
  /**
   * A crowd: many figures per frame (CollectionCrowd's band, the recap, the tableau margins).
   * Crowds draw through one shared ev-ui layer with 1px rims (each figure at its own
   * transform, props included); otherwise each figure draws on its own with the single-figure
   * 2px rim.
   */
  crowd?: boolean;
  /**
   * Per-frame figure source, called once at the top of each frame. `width` is the field's
   * measured width; `greeting` is the PREVIOUS frame's greeting set, because hover is resolved
   * after this call (hover needs positions, and positions would then need hover). One frame of
   * latency, ~16ms.
   *
   * Extra parameters are appended positionally so a narrower `(t, dt) => …` callback stays
   * assignable -- CollectionCrowd relies on that.
   */
  figuresFor?: (
    t: number, dt: number, width: number, greeting: ReadonlySet<string>,
  ) => FieldFigure[];
  /** Scene props (a cannon). Painted BEHIND the figures, so a bobit can pass in front. */
  propsList?: FieldProp[];
  /** Per-frame prop source, called alongside `figuresFor`. */
  propsFor?: (t: number, dt: number, width: number) => FieldProp[];
  /** Per-frame effect source: smoke and flashes, painted in FRONT of the figures. */
  effectsFor?: (t: number, dt: number, width: number) => FieldEffect[];
  className?: string;
  style?: CSSProperties;
}

/** Fallback barrel colour, for a prop that did not name one. */
const CANNON_COLOR = '#6B7686';
/**
 * Last-resort foliage colour for a `tableau` prop that supplied none.
 *
 * A fallback, never the intended path: the caller knows the theme and this file does not, and
 * a fixed green is wrong against one of the two backgrounds. `TableauMargin` always passes one.
 */
const LEAF_COLOR = '#5E8C4A';

// ev-figures.js caps at 1.5 and CTC's old canvas capped at 2. 1.5 is the landing page's
// measured choice and one of the levers the stage 2 spike will revisit.
const DPR_CAP = 1.5;

/** Half-width of the alpha window sampled around the cursor, in css px. Matches ev-figures.js. */
const INK_PAD = 6;

/** Rim widths in CSS px: a figure on its own, and one in a crowd (the engine's defaults). */
const RIM_SINGLE = 2;
const RIM_CROWD = 1;

export function BobitField({
  figures, height, animate = true, interactive = false, onFigureClick, bubbles, figuresFor,
  propsList, propsFor, effectsFor, repaintKey, crowd = false,
  className, style,
}: BobitFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scratchRef = useRef<HTMLCanvasElement | null>(null);

  // The rAF closure reads these refs rather than closing over props, so a fresh `figures`
  // array on every parent render does not restart the animation clock at 0 and make every
  // figure visibly jump. (BobitScene and BobitCardGreeter both carried a comment about
  // exactly this hazard; here the fix lives in one place instead of at every call site.)
  const figuresRef = useRef(figures);
  const greetRef = useRef<GreetState>({});
  const poofRef = useRef<PoofState>(POOF_IDLE);
  const gestureRef = useRef<GestureState>(GESTURE_IDLE);
  const hoveredRef = useRef<string | null>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  // Touch fires no mousemove, so a tap publishes its point here and this holds the window
  // open long enough for renderFrame to resolve hover from it at least once.
  const tapHoverUntilRef = useRef(0);
  const widthRef = useRef(0);
  const clockRef = useRef(0);
  const fleeRef = useRef<FleeState>({});
  // Frozen at the last pre-stun frame, so the room holds its pose rather than resetting to t=0.
  const stunClockRef = useRef(0);
  // Published by the render effect so the pointer handlers can hit-test with real ink.
  const probeRef = useRef<((f: FieldFigure, x: number, y: number) => boolean) | null>(null);
  // Kept in a ref so changing the handler does not tear down and rebuild every listener.
  const clickRef = useRef(onFigureClick);
  // Same reason as clickRef: swapping the callback must not tear down the animation loop.
  const figuresForRef = useRef(figuresFor);
  // Figures with xFrac resolved against the measured width. Pointer handlers read THIS, not
  // figuresRef, or a hit test would use unresolved fractional x values as pixels.
  const resolvedRef = useRef<FieldFigure[]>(figures);
  const bubbleRef = useRef<BubbleState>({});
  // Props and effects ride in refs for the same reason the figure source does: swapping the
  // callback must not tear down and rebuild the animation loop.
  const propsListRef = useRef(propsList);
  const propsForRef = useRef(propsFor);
  const effectsForRef = useRef(effectsFor);

  useEffect(() => { figuresRef.current = figures; }, [figures]);
  useEffect(() => { clickRef.current = onFigureClick; }, [onFigureClick]);
  useEffect(() => { figuresForRef.current = figuresFor; }, [figuresFor]);
  useEffect(() => { propsListRef.current = propsList; }, [propsList]);
  useEffect(() => { propsForRef.current = propsFor; }, [propsFor]);
  useEffect(() => { effectsForRef.current = effectsFor; }, [effectsFor]);

  // Opening resets a bubble's lifetime, so only genuinely new or changed text re-arms it --
  // otherwise a parent re-render would hold every bubble open forever.
  useEffect(() => {
    const want = bubbles || {};
    for (const id of Object.keys(want)) {
      const live = bubbleRef.current[id];
      if (!live || live.text !== want[id]) {
        bubbleRef.current = bubbleReduce(bubbleRef.current, { type: 'open', id, text: want[id] }, 0);
      }
    }
    for (const id of Object.keys(bubbleRef.current)) {
      if (!(id in want)) {
        bubbleRef.current = bubbleReduce(bubbleRef.current, { type: 'dismiss', id }, 0);
      }
    }
  }, [bubbles]);

  const prefersReducedMotion = useReducedMotion();
  const running = animate && !prefersReducedMotion;

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);

    const resize = () => {
      const w = canvas.clientWidth;
      widthRef.current = w;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    // Observed AFTER renderFrame exists, so a static field can repaint on resize. Resizing a
    // canvas clears it, and without a repaint the band simply went blank.
    let ro: ResizeObserver | null = null;

    // Two crowd layers. `layer` draws on an offscreen and composites it, for frames with props
    // already on the canvas behind the crowd. `direct` draws straight onto the canvas, for
    // frames where nothing is on it yet: no offscreen clear, composite or flush, and the
    // shadows go in behind afterwards (destination-over). Same picture either way.
    const layer = crowd ? createLayer(canvas) : null;
    const direct = crowd ? createLayer(canvas, { createSurface: () => null }) : null;

    interface Resolved {
      f: FieldFigure; pose: Pose; opts: DrawOpts; originY: number;
    }

    /** What a figure looks like this frame: its pose, its draw options and its pelvis line. */
    const resolve = (
      f: FieldFigure, t: number, greeting: boolean, gclock: number,
    ): Resolved | null => {
      const animKey = resolveAnimKey(f, greeting, !!ALL_ANIMATIONS[f.anim]?.seated);
      const anim = ALL_ANIMATIONS[animKey] || ALL_ANIMATIONS[f.anim];
      if (!anim) return null;

      // Reduced motion: the move's still pose, whatever the clock or the figure's phase says.
      // A move the engine has no still for keeps the frame it was frozen on before (phase only).
      const still = prefersReducedMotion ? stillTime(animKey) : null;
      const poseT = prefersReducedMotion
        ? (still ?? (f.phase || 0))
        : (greeting ? gclock : t + (f.phase || 0));
      const pose = anim.frame(poseT, f.vars);
      const opts: DrawOpts = {
        color: f.color,
        // Animated props (swirl, paddle) take the still time so the prop matches the pose.
        time: prefersReducedMotion ? (still ?? 0) : t,
        ...(anim.book ? { book: true } : {}),
        ...(anim.swirl ? { swirl: true } : {}),
        ...(anim.laptop ? { laptop: true } : {}),
        ...(anim.chair ? { chair: true } : {}),
        ...(anim.desk ? { desk: true } : {}),
        ...(anim.cane ? { cane: true } : {}),
        ...(anim.paddle ? { paddle: true } : {}),
        ...(anim.mega ? { mega: true } : {}),
        ...(anim.arm ? { arm: anim.arm as 'L' | 'R' } : {}),
        ...f.props,
      };
      return { f, pose, opts, originY: f.groundY - pelvisOffset(animKey) * f.scale };
    };

    /** One figure at its own transform, rimmed on its own (`draw`'s offscreen path). */
    const drawAlone = (c: CanvasRenderingContext2D, r: Resolved, rim: number, dprNow: number) => {
      const { f } = r;
      c.save();
      c.translate(f.x, r.originY);
      c.scale(f.flip ? -f.scale : f.scale, f.scale);
      draw(c, computePose(r.pose, CFG, { x: 0, y: 0 }), CFG, {
        ...r.opts, rim, scale: f.scale, dpr: dprNow,
      });
      c.restore();
    };

    /** Draw one figure, shadow first, at its own place on the field. */
    const paint = (
      c: CanvasRenderingContext2D, f: FieldFigure, t: number, greeting: boolean, gclock: number,
      rim = RIM_SINGLE, dprNow = dpr,
    ) => {
      const r = resolve(f, t, greeting, gclock);
      if (!r) return;
      if (f.shadow !== false) drawShadow(c, f.x, f.groundY, 16 * f.scale, SHADOW_INK);
      drawAlone(c, r, rim, dprNow);
    };

    /**
     * A crowd frame: every figure through a shared layer, back to front, each at its own
     * transform and cutting a 1px rim into the figures behind it, plus every shadow behind
     * them. `list` arrives in depth order already. `empty`: nothing has been drawn on the canvas
     * this frame, so the figures may go straight onto it (see `direct`).
     */
    const paintCrowd = (list: Resolved[], empty: boolean) => {
      const lay = empty ? direct : layer;
      if (!lay) return;
      if (!empty) {
        for (const r of list) {
          if (r.f.shadow !== false) drawShadow(ctx, r.f.x, r.f.groundY, 16 * r.f.scale, SHADOW_INK);
        }
      }
      lay.begin();
      for (const r of list) {
        const { f } = r;
        const s = f.scale;
        lay.add(computePose(r.pose, CFG, { x: 0, y: 0 }), CFG, {
          ...r.opts, rim: RIM_CROWD, scale: s, dpr, groundY: f.groundY,
          transform: [f.flip ? -s : s, 0, 0, s, f.x, r.originY],
        });
      }
      lay.end();
      if (empty) {
        // Behind the figures, in reverse so the later shadow still lies over the earlier one.
        ctx.save();
        ctx.globalCompositeOperation = 'destination-over';
        for (let i = list.length - 1; i >= 0; i--) {
          const { f } = list[i];
          if (f.shadow !== false) drawShadow(ctx, f.x, f.groundY, 16 * f.scale, SHADOW_INK);
        }
        ctx.restore();
      }
    };

    /**
     * Is the point on painted ink for THIS figure? Renders the one candidate alone to a
     * scratch canvas and reads the alpha window around the point. Only ever called for a
     * bounds-matching candidate, and it stops at the first hit, so a crowded field costs one
     * scratch render per hit test rather than one per figure.
     */
    const probeInk = (f: FieldFigure, px: number, py: number): boolean => {
      let scratch = scratchRef.current;
      if (!scratch) {
        scratch = document.createElement('canvas');
        scratchRef.current = scratch;
      }
      const b = figureBounds(f);
      const w = Math.max(1, Math.ceil(b.right - b.left));
      const h = Math.max(1, Math.ceil(b.bottom - b.top));
      if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h; }
      const sc = scratch.getContext('2d', { willReadFrequently: true });
      if (!sc) return false;

      sc.setTransform(1, 0, 0, 1, 0, 0);
      sc.clearRect(0, 0, w, h);
      sc.translate(-b.left, -b.top);
      const greeting = isGreeting(greetRef.current, f.id);
      // Unrimmed: the ink test wants the whole silhouette, gaps included.
      paint(sc, f, clockRef.current, greeting, greetClock(greetRef.current, f.id), 0, 1);

      const lx = Math.round(px - b.left);
      const ly = Math.round(py - b.top);
      const x0 = Math.max(0, lx - INK_PAD);
      const y0 = Math.max(0, ly - INK_PAD);
      const bw = Math.min(w - x0, INK_PAD * 2 + 1);
      const bh = Math.min(h - y0, INK_PAD * 2 + 1);
      if (bw <= 0 || bh <= 0) return false;

      try {
        const d = sc.getImageData(x0, y0, bw, bh).data;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return true;
      } catch {
        return false; // vectors only, so this should never taint -- but never throw at a user
      }
      return false;
    };

    probeRef.current = probeInk;

    const renderFrame = (t: number, dt: number) => {
      clockRef.current = t;
      const w = widthRef.current;
      // The stun is a TOTAL freeze, positions included -- see the `frozen` comment below.
      // `frozen` only pins the animation clock, and a `figuresFor` source advances its own
      // wandering off `dt`, so without this the rail would keep sliding figures along in a
      // frozen pose for the whole stunned second. Handing it dt = 0 makes wanderAdvance a
      // no-op and changes nothing else.
      const dtEff = poofRef.current.phase === 'stunned' ? 0 : dt;
      const source = figuresForRef.current
        ? figuresForRef.current(t, dtEff, w, greetingIds(greetRef.current))
        : figuresRef.current;
      const all = resolveX(source, w);
      resolvedRef.current = all;
      const poof = poofRef.current;

      // A tap's hover expires on its own, so the greet linger drains and the figure settles.
      if (tapHoverUntilRef.current && performance.now() >= tapHoverUntilRef.current) {
        pointerRef.current = null;
        tapHoverUntilRef.current = 0;
      }

      // Resolve hover before drawing, so a greeting figure is painted greeting this frame.
      if (interactive && poof.phase === 'idle') {
        const p = pointerRef.current;
        const hit = p ? figureAtPoint(all.filter(f => f.greetable !== false), p.x, p.y, probeInk) : null;
        hoveredRef.current = hit ? hit.id : null;
      } else {
        hoveredRef.current = null;
      }
      greetRef.current = greetReduce(greetRef.current, hoveredRef.current, dt);

      if (poof.phase !== 'idle') poofRef.current = poofReduce(poof, { type: 'tick', dt });
      const now = poofRef.current;

      bubbleRef.current = bubbleReduce(bubbleRef.current, { type: 'tick' }, dt);
      // Everything shuts up at the burst. ev-figures.js calls dismissBubbles() here for a
      // reason worth keeping: a bubble closed any other way leaves a dangling handle on its
      // Bobit and he never goes back to what he was doing.
      if (now.phase === 'poof' && poof.phase !== 'poof') {
        bubbleRef.current = bubbleReduce(bubbleRef.current, { type: 'dismissAll' }, 0);
      }

      // The room arms once, on entering 'fleeing'.
      if (now.phase === 'fleeing' && poof.phase !== 'fleeing') {
        fleeRef.current = armFlee(all, now.victimId, w);
      }
      if (now.phase === 'fleeing') {
        fleeRef.current = fleeAdvance(fleeRef.current, dt, w);
        if (allGone(fleeRef.current)) {
          poofRef.current = poofReduce(poofRef.current, { type: 'allGone' });
        }
      }

      ctx.clearRect(0, 0, w, height);

      // Nothing survives the exodus: the page stays empty until reload, as on the landing page.
      if (poofRef.current.phase === 'cleared') return;

      // The victim leaves the field the instant the burst fires; the smoke holds his spot.
      const visible = now.taken ? all.filter(f => f.id !== now.victimId) : all;

      // The stun pins everybody at dt = 0 for its full second. Deliberately a hard freeze:
      // in ev-figures.js the dropped props are the only thing moving through it, and that
      // stillness is what sells the shock.
      const frozen = now.phase === 'stunned';

      // Props first: they stand behind the crowd, so a bobit walking past the cannon reads
      // correctly rather than vanishing behind it.
      const propList = propsForRef.current
        ? propsForRef.current(t, dtEff, w)
        : (propsListRef.current ?? []);
      for (const pr of propList) {
        if (pr.kind === 'cannon') {
          drawCannon(
            ctx, pr.x, pr.groundY, pr.scale, pr.angle ?? -32, pr.flip, pr.color || CANNON_COLOR,
          );
        }
        if (pr.kind === 'tableau') {
          drawTableau(
            ctx, pr.side ?? 'right', pr.built ?? 0,
            pr.x, pr.groundY, pr.scale,
            pr.color || CANNON_COLOR, pr.leafColor || LEAF_COLOR,
            pr.site as Parameters<typeof drawTableau>[8],
          );
        }
      }

      const crowdList: Resolved[] = [];
      const place = (f: FieldFigure, ft: number, greeting: boolean, gclock: number) => {
        if (!layer) { paint(ctx, f, ft, greeting, gclock); return; }
        const r = resolve(f, ft, greeting, gclock);
        if (r) crowdList.push(r);
      };
      for (const f of sortByDepth(visible)) {
        const run = fleeRef.current[f.id];
        if (run) {
          if (run.gone) continue;
          place({ ...f, x: run.x, anim: 'scurry', flip: run.dir > 0 }, t, false, 0);
          continue;
        }
        place(
          f,
          frozen ? stunClockRef.current : t,
          !frozen && isGreeting(greetRef.current, f.id),
          greetClock(greetRef.current, f.id),
        );
      }
      if (layer) paintCrowd(crowdList, propList.length === 0);
      if (!frozen) stunClockRef.current = t;

      for (const f of all) {
        const b = bubbleRef.current[f.id];
        if (!b || fleeRef.current[f.id]) continue;
        drawBubble(ctx, f, b.text, b.ttl);
      }

      // Effects last: smoke and a flash belong in FRONT of whoever they are happening to.
      const effectList = effectsForRef.current ? effectsForRef.current(t, dtEff, w) : [];
      for (const e of effectList) {
        if (e.kind === 'smoke') {
          // Expands and fades over its life, so a puff reads as dispersing rather than as a
          // disc that blinks out.
          const alpha = Math.max(0, 1 - e.t / SMOKE_DUR);
          drawSmokePuff(
            ctx, e.x, e.y, e.spread * (0.6 + e.t), alpha, e.id.length, t, e.color || POOF_SMOKE,
          );
        } else {
          // A hard white disc that dies fast: the MOMENT of arrival, not a glow around it.
          const k = Math.max(0, 1 - e.t / FLASH_DUR);
          ctx.save();
          ctx.globalAlpha = k;
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(e.x, e.y - e.spread * 0.4, e.spread * (1.6 - k), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      drawPoofSmoke(ctx, now, all);
    };

    ro = new ResizeObserver(() => {
      resize();
      if (!running) renderFrame(0, 0);
    });
    ro.observe(canvas);

    if (!running) {
      renderFrame(0, 0);
      return () => ro?.disconnect();
    }

    let rafId = 0;
    const start = performance.now();
    let last = start;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); // clamp, so a backgrounded tab does not lurch
      last = now;
      renderFrame((now - start) / 1000, dt);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      ro?.disconnect();
      cancelAnimationFrame(rafId);
    };
  }, [height, running, prefersReducedMotion, interactive, repaintKey, crowd]);

  // ── pointer wiring ────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!interactive) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const local = (clientX: number, clientY: number) => {
      const r = canvas.getBoundingClientRect();
      return { x: clientX - r.left, y: clientY - r.top };
    };

    /** Where in this figure's own box the press landed, as a fraction. */
    const fraction = (f: FieldFigure, x: number, y: number) => {
      const b = figureBounds(f);
      const w = b.right - b.left, h = b.bottom - b.top;
      return { fx: w > 0 ? (x - b.left) / w : 0.5, fy: h > 0 ? (y - b.top) / h : 1 };
    };

    const apply = (emit: PoofEvent | null) => {
      if (emit) poofRef.current = poofReduce(poofRef.current, emit);
    };

    const poofableAt = (x: number, y: number) => {
      const candidates = resolvedRef.current.filter(f => f.poofable !== false);
      const probe = probeRef.current;
      // Ink, not bounding box. Grabbing a figure you were not actually pointing at is the
      // one mistake this gesture cannot afford -- it destroys something.
      if (!probe) return null;
      return figureAtPoint(candidates, x, y, probe);
    };

    const onClick = (e: MouseEvent) => {
      const handler = clickRef.current;
      const probe = probeRef.current;
      if (!handler || !probe || poofRef.current.phase !== 'idle') return;
      const p = local(e.clientX, e.clientY);
      const hit = figureAtPoint(resolvedRef.current, p.x, p.y, probe);
      if (hit) handler(hit);
    };

    const onMove = (e: MouseEvent) => { pointerRef.current = local(e.clientX, e.clientY); };
    const onLeave = () => {
      pointerRef.current = null;
      tapHoverUntilRef.current = 0;
      const r = gestureReduce(gestureRef.current, { kind: 'cancel' });
      gestureRef.current = r.state; apply(r.emit);
    };

    const onDown = (e: MouseEvent) => {
      const p = local(e.clientX, e.clientY);
      const hit = poofableAt(p.x, p.y);
      const f = hit ? fraction(hit, p.x, p.y) : { fx: 0, fy: 0 };
      const r = gestureReduce(gestureRef.current, {
        kind: 'mousedown', button: e.button, x: p.x, y: p.y,
        id: hit ? hit.id : null, fx: f.fx, fy: f.fy,
      });
      gestureRef.current = r.state; apply(r.emit);
    };

    const onUp = (e: MouseEvent) => {
      const r = gestureReduce(gestureRef.current, { kind: 'mouseup', button: e.button });
      gestureRef.current = r.state; apply(r.emit);
    };

    const onContextMenu = (e: MouseEvent) => {
      if (shouldSuppressContextMenu(gestureRef.current)) e.preventDefault();
    };

    const onTouchStart = (e: TouchEvent) => {
      const t0 = e.touches[0];
      if (!t0) return;
      const p = local(t0.clientX, t0.clientY);
      // Touch fires no mousemove, so publish the tap as a pointer position: this is what
      // makes a tap read as hover AND click, per the landing page's touch model.
      pointerRef.current = p;
      tapHoverUntilRef.current = performance.now() + TAP_HOVER_MS;
      const hit = poofableAt(p.x, p.y);
      const f = hit ? fraction(hit, p.x, p.y) : { fx: 0, fy: 0 };
      const r = gestureReduce(gestureRef.current, {
        kind: 'touchstart', touches: e.touches.length, x: p.x, y: p.y,
        id: hit ? hit.id : null, fx: f.fx, fy: f.fy, now: performance.now(),
      });
      gestureRef.current = r.state; apply(r.emit);
    };

    const onTouchMove = (e: TouchEvent) => {
      const t0 = e.touches[0];
      if (!t0) return;
      const p = local(t0.clientX, t0.clientY);
      // Keep following the finger while it is still a tap; once the window has expired
      // (dragged into a hold, or just old) leave pointerRef alone so it can settle.
      if (performance.now() < tapHoverUntilRef.current) pointerRef.current = p;
      const r = gestureReduce(gestureRef.current, {
        kind: 'touchmove', x: p.x, y: p.y, touches: e.touches.length, now: performance.now(),
      });
      gestureRef.current = r.state; apply(r.emit);
    };

    const onTouchEnd = () => {
      const r = gestureReduce(gestureRef.current, { kind: 'touchend' });
      gestureRef.current = r.state; apply(r.emit);
    };

    // The arming timer only advances on touchmove, and a finger held perfectly still fires
    // no move events -- so nudge it on an interval while a touch is pending.
    const armPoll = window.setInterval(() => {
      if (gestureRef.current.touchArmedAt === null || gestureRef.current.armed) return;
      const r = gestureReduce(gestureRef.current, {
        kind: 'touchmove',
        x: gestureRef.current.startX, y: gestureRef.current.startY,
        touches: 1, now: performance.now(),
      });
      gestureRef.current = r.state; apply(r.emit);
    }, 60);

    canvas.addEventListener('click', onClick);
    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('mouseleave', onLeave);
    canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', onLeave);
    document.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchmove', onTouchMove, { passive: true });
    canvas.addEventListener('touchend', onTouchEnd);
    canvas.addEventListener('touchcancel', onTouchEnd);

    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onLeave(); };
    document.addEventListener('keydown', onKey);

    return () => {
      window.clearInterval(armPoll);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('mouseleave', onLeave);
      canvas.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('blur', onLeave);
      document.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
      document.removeEventListener('keydown', onKey);
    };
  }, [interactive]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
      style={{
        display: 'block', width: '100%', height,
        pointerEvents: interactive ? 'auto' : 'none',
        cursor: interactive && onFigureClick ? 'pointer' : undefined,
        touchAction: interactive ? 'pan-y' : undefined,
        ...style,
      }}
    />
  );
}

/**
 * The smoke, drawn last so it sits over every figure. Radius envelopes are ev-figures.js's
 * measured ones: the build-up peaks at 34 and draws BACK to ~22 through the shimmy, because
 * an ever-growing cloud buried the figure right when his struggle is the whole point.
 */
function drawPoofSmoke(ctx: CanvasRenderingContext2D, poof: PoofState, figures: FieldFigure[]) {
  if (poof.phase === 'idle' || poof.phase === 'cleared' || poof.phase === 'stunned') return;
  if (poof.phase === 'fleeing') return;

  const victim = figures.find(f => f.id === poof.victimId);
  if (!victim && !poof.taken) return;

  // Follow him while he is still there; hold his last spot once he is taken.
  const anchor = victim
    ? (() => {
      const b = figureBounds(victim);
      return { x: b.left + poof.fx * (b.right - b.left), y: b.top + poof.fy * (b.bottom - b.top) };
    })()
    : null;
  if (!anchor) return;

  const seed = 11;
  if (poof.phase === 'holding') {
    const k = Math.min(1, poof.t / POOF_HOLD);
    let spread = 12 + k * k * 22;
    if (k > 0.7) spread *= 1 - (k - 0.7) * 1.2;
    drawSmoke(ctx, anchor.x, anchor.y, spread, 0.12 + k * 0.7, seed, poof.t, POOF_SMOKE);
  } else if (poof.phase === 'fizzle') {
    const f = Math.max(0, 1 - poof.t / 0.4);
    drawSmoke(ctx, anchor.x, anchor.y, 20 * f, 0.5 * f, seed, poof.t, POOF_SMOKE);
  } else if (poof.phase === 'poof') {
    const b = Math.min(1, poof.t / POOF_BURST);
    drawSmoke(ctx, anchor.x, anchor.y - 10, 58 + b * 70, 1 - b, seed, poof.t, POOF_SMOKE);
  }
}

/**
 * A speech bubble above a figure's head, drawn in the field canvas.
 *
 * Canvas rather than DOM, unlike ev-quotes.js: the field is already an aria-hidden decorative
 * surface, so there is no accessible text to lose, and keeping bubbles in the same canvas
 * means they inherit the depth sort and the poof's dismissal for free.
 *
 * Fades out over the last second rather than vanishing, so an expiring bubble reads as the
 * speaker finishing rather than being cut off.
 */
function drawBubble(
  ctx: CanvasRenderingContext2D, f: FieldFigure, text: string, ttl: number,
) {
  const FONT_PX = 12;
  const PAD_X = 9;
  const PAD_Y = 7;
  const RADIUS = 8;
  const TAIL = 7;
  const MAX_W = 190;

  ctx.save();
  ctx.font = `600 ${FONT_PX}px 'Manrope', system-ui, sans-serif`;
  ctx.textBaseline = 'top';

  // Wrap to MAX_W. Short lines are the norm, so a simple greedy pass is enough.
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > MAX_W - PAD_X * 2 && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  const textW = Math.max(...lines.map(l => ctx.measureText(l).width));
  const boxW = textW + PAD_X * 2;
  const lineH = FONT_PX * 1.35;
  const boxH = lines.length * lineH + PAD_Y * 2;

  const bounds = figureBounds(f);
  const cx = f.x;
  const bottom = bounds.top - 6;          // just above the head
  const top = bottom - boxH;
  const left = cx - boxW / 2;

  ctx.globalAlpha = Math.min(1, ttl);      // fade through the final second

  ctx.beginPath();
  ctx.moveTo(left + RADIUS, top);
  ctx.arcTo(left + boxW, top, left + boxW, top + boxH, RADIUS);
  ctx.arcTo(left + boxW, top + boxH, left, top + boxH, RADIUS);
  ctx.arcTo(left, top + boxH, left, top, RADIUS);
  ctx.arcTo(left, top, left + boxW, top, RADIUS);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = 'rgba(23,43,77,0.18)';
  ctx.lineWidth = 1.2;
  ctx.fill();
  ctx.stroke();

  // Tail, pointing down at the speaker.
  ctx.beginPath();
  ctx.moveTo(cx - TAIL, bottom - 1);
  ctx.lineTo(cx, bottom + TAIL);
  ctx.lineTo(cx + TAIL, bottom - 1);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.fillStyle = '#172B4D';
  lines.forEach((l, i) => {
    ctx.fillText(l, cx - textW / 2, top + PAD_Y + i * lineH);
  });

  ctx.restore();
}
