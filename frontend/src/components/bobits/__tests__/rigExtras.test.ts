import { describe, it, expect } from 'vitest';
import { figColor, FIG_COLORS, drawSmokePuff, SMOKE_PURPLE } from '../rigExtras';

// The CTC-only poses (EXTRA_ANIMATIONS, ALL_ANIMATIONS, clap, highfive, splayed, flail) moved to
// ev-ui's engine with their tests. What stays here is CTC's own: the palette and the coloured puff.

describe('figColor', () => {
  it('picks from the light palette when not dark', () => {
    expect(figColor(0, false)).toBe(FIG_COLORS.light[0]);
  });

  it('picks from the dark palette when dark', () => {
    expect(figColor(0, true)).toBe(FIG_COLORS.dark[0]);
  });

  it('wraps past the end of the palette', () => {
    expect(figColor(6, false)).toBe(FIG_COLORS.light[0]);
    expect(figColor(7, true)).toBe(FIG_COLORS.dark[1]);
  });
});

/** Records the fillStyles and ops a draw call actually used. */
function recordingCtx() {
  const fills: string[] = [];
  const calls: string[] = [];
  return {
    fills, calls,
    ctx: {
      save() { calls.push('save'); }, restore() { calls.push('restore'); },
      beginPath() {}, fill() { calls.push('fill'); },
      arc() {},
      set fillStyle(v: string) { fills.push(v); },
      get fillStyle() { return fills[fills.length - 1] ?? ''; },
      globalAlpha: 1,
    } as unknown as CanvasRenderingContext2D,
  };
}

describe('drawSmokePuff', () => {
  it('paints in the colour it is given, not the rig grey', () => {
    const { ctx, fills } = recordingCtx();
    drawSmokePuff(ctx, 0, 0, 20, 1, 1, 0, SMOKE_PURPLE);
    expect(fills).toContain(SMOKE_PURPLE);
    expect(fills).not.toContain('#8A8F98');
  });

  it('draws nothing at all when it has no alpha or no spread', () => {
    for (const [spread, alpha] of [[20, 0], [0, 1], [-5, 1]]) {
      const { ctx, calls } = recordingCtx();
      drawSmokePuff(ctx, 0, 0, spread, alpha, 1, 0, SMOKE_PURPLE);
      expect(calls).toEqual([]);
    }
  });

  it('restores the context it was handed', () => {
    const { ctx, calls } = recordingCtx();
    drawSmokePuff(ctx, 0, 0, 20, 1, 1, 0, SMOKE_PURPLE);
    expect(calls.filter(c => c === 'save').length)
      .toBe(calls.filter(c => c === 'restore').length);
  });

  it('puts several puffs down, not one blob', () => {
    const { ctx, calls } = recordingCtx();
    drawSmokePuff(ctx, 0, 0, 20, 1, 1, 0, SMOKE_PURPLE);
    expect(calls.filter(c => c === 'fill').length).toBeGreaterThan(4);
  });
});
