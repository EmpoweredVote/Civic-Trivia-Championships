import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, act } from '@testing-library/react';
import { ALL_ANIMATIONS, CFG, computePose, stillJoints, stillTime } from '@empoweredvote/ev-ui/bobit';
import { BobitTrophyCarry } from './BobitTrophyCarry';
import { BobitField } from './BobitField';
import type { FieldFigure } from './fieldGeometry';
import { setReducedMotion, drawCalls } from '../../test/dom-setup';
import { drawn, resetDrawn } from '../../test/bobitRecorder';

vi.mock('@empoweredvote/ev-ui/bobit', async (orig) => {
  const { wrapBobit } = await import('../../test/bobitRecorder');
  return wrapBobit(await orig<typeof import('@empoweredvote/ev-ui/bobit')>());
});

/**
 * Under prefers-reduced-motion nothing moves: each figure is drawn ONCE in its move's still
 * pose (the frame chosen to show the action), and no animation frame is requested.
 */
const ORIGIN = { x: 0, y: 0 };
const variant = (move: string, vars: Record<string, unknown>) =>
  computePose(ALL_ANIMATIONS[move].frame(stillTime(move)!, vars as never), CFG, ORIGIN);

beforeEach(() => resetDrawn());
// Spies on performance.now / rAF / ResizeObserver must not leak into the next test.
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** A ResizeObserver whose callbacks the test fires by hand, as a browser does after observe(). */
function stubFiringResizeObserver(): () => void {
  const cbs: Array<() => void> = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb: () => void) { cbs.push(cb); }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  return () => act(() => { cbs.forEach((cb) => cb()); });
}

describe('BobitTrophyCarry — reduced motion', () => {
  it('draws both carriers in the carryGrip still, each with its own hand, and asks for no frames', () => {
    setReducedMotion(true);
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    render(<BobitTrophyCarry darkMode={false} isMobile={false} />);

    expect(raf).not.toHaveBeenCalled();
    expect(drawn).toHaveLength(2);
    const [rear, lead] = drawn;
    expect(rear.joints).toEqual(variant('carryGrip', { hand: 'R' }));
    expect(lead.joints).toEqual(variant('carryGrip', { hand: 'L' }));
  });
});

describe('BobitTrophyCarry — reduced motion, resize and input', () => {
  it('repaints the still after a resize (a canvas resize clears it)', () => {
    setReducedMotion(true);
    const fire = stubFiringResizeObserver();
    render(<BobitTrophyCarry darkMode={false} isMobile={false} />);
    const before = drawn.length;
    fire();
    expect(drawn.length).toBe(before + 2);
    expect(drawn.slice(-2)[1].joints).toEqual(variant('carryGrip', { hand: 'L' }));
  });

  it('resumes walking from where it stands when reduced motion is switched off', () => {
    let nowMs = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { frames.push(cb); return frames.length; });
    setReducedMotion(true);
    const { container } = render(<BobitTrophyCarry darkMode={false} isMobile={false} />);
    const canvas = container.querySelector('canvas')!;

    nowMs += 10_000; // ten seconds of reduced motion
    act(() => setReducedMotion(false));
    const mark = drawCalls(canvas).length;
    act(() => { frames.shift()!(nowMs); });

    const xs = drawCalls(canvas).slice(mark).filter((c) => c.method === 'translate').map((c) => c.args[0] as number);
    expect(xs.length).toBeGreaterThan(0);
    // Centred is ~20px in jsdom (zero width); the jump would carry them ~300px right.
    for (const x of xs) expect(x).toBeLessThan(100);
  });

  it('ignores Enter under reduced motion and does not promise a click', () => {
    setReducedMotion(true);
    render(<BobitTrophyCarry darkMode={false} isMobile={false} />);
    const btn = screen.getByRole('button');
    expect(btn.getAttribute('aria-label')).not.toMatch(/click/i);
    expect(btn.getAttribute('aria-label')).toMatch(/Bobits carrying/);
    const before = drawn.length;
    fireEvent.keyDown(btn, { key: 'Enter' });
    expect(drawn.length).toBe(before);
  });
});

describe('BobitField — reduced motion', () => {
  const fig = (over: Partial<FieldFigure>): FieldFigure => ({
    id: 'a', x: 40, groundY: 80, scale: 0.3, color: '#007D99', anim: 'stroll', phase: 3.7,
    ...over,
  } as FieldFigure);

  it('draws each figure in its own move\'s still pose, ignoring its animation phase', () => {
    setReducedMotion(true);
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    render(
      <BobitField
        height={100}
        crowd
        figures={[fig({ id: 'a', anim: 'stroll' }), fig({ id: 'b', anim: 'cheer', x: 90 })]}
      />,
    );

    expect(raf).not.toHaveBeenCalled();
    expect(drawn).toHaveLength(2);
    const joints = drawn.map((d) => d.joints);
    expect(joints).toContainEqual(stillJoints('stroll', CFG, ORIGIN));
    expect(joints).toContainEqual(stillJoints('cheer', CFG, ORIGIN));
  });

  it('keeps pose variants, and hands animated props the still time', () => {
    setReducedMotion(true);
    render(
      <BobitField
        height={100}
        crowd
        figures={[fig({ id: 'a', anim: 'highfive', vars: { hand: 'L' } }), fig({ id: 'b', anim: 'paddleball', x: 90 })]}
      />,
    );
    expect(drawn.map((d) => d.joints)).toContainEqual(variant('highfive', { hand: 'L' }));
    const paddle = drawn.find((d) => d.opts.paddle);
    expect(paddle?.opts.time).toBe(stillTime('paddleball'));
  });
});
