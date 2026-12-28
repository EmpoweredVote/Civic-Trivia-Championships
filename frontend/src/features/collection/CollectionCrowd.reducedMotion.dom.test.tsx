import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import { CFG, stillJoints } from '@empoweredvote/ev-ui/bobit';
import { CollectionCrowd } from './CollectionCrowd';
import { bandFor } from './crowdLayout';
import { assignPerch, initAgents, makeRand, settleMoves, startMove } from './crowdAgents';
import { setReducedMotion } from '../../test/dom-setup';
import { drawn, resetDrawn } from '../../test/bobitRecorder';

vi.mock('@empoweredvote/ev-ui/bobit', async (orig) => {
  const { wrapBobit } = await import('../../test/bobitRecorder');
  return wrapBobit(await orig<typeof import('@empoweredvote/ev-ui/bobit')>());
});

/**
 * Reduced motion on the crowd: nothing moves, each resident is drawn once in his move's still
 * pose, and a bobit who was sent walking is already at his destination. The drawing itself
 * lives in BobitField; this file holds the crowd's half (which move each resident is in, and
 * where he stands).
 */
const ORIGIN = { x: 0, y: 0 };
const MARGIN = { width: 320, height: 700 };

beforeEach(() => resetDrawn());
// Spies on performance.now / rAF / ResizeObserver must not leak into the next test.
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('CollectionCrowd — reduced motion still poses', () => {
  it('draws an earned bobit in a still pose and requests no animation frames', () => {
    setReducedMotion(true);
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    const props = {
      slug: 'rm-still-poses', darkMode: false, isMobile: false, finished5of5: false,
      leftMargin: MARGIN, rightMargin: MARGIN,
    };
    const utils = render(<CollectionCrowd {...props} lastAnswer={null} />);
    utils.rerender(
      <CollectionCrowd {...props} lastAnswer={{ questionId: 'rm-q1', correct: true, streak: 1 }} />,
    );

    expect(raf).not.toHaveBeenCalled();
    // Only the crowd's figures: the band draws residents through the layer.
    // An earned bobit is greeted as `friendly`; a resident otherwise strolls or stands.
    const stills = ['stroll', 'standstill', 'friendly'].map((m) => stillJoints(m, CFG, ORIGIN));
    expect(drawn.length).toBeGreaterThan(0);
    for (const d of drawn) expect(stills).toContainEqual(d.joints);
  });
});

describe('CollectionCrowd — theme change under reduced motion', () => {
  it('repaints the band in the new colours', () => {
    setReducedMotion(true);
    const answered = { questionId: 'rm-t1', correct: true, streak: 1 };
    const props = {
      slug: 'rm-theme', isMobile: false, finished5of5: false, lastAnswer: null,
      leftMargin: MARGIN, rightMargin: MARGIN,
    };
    const utils = render(<CollectionCrowd {...props} darkMode={false} />);
    utils.rerender(
      <CollectionCrowd {...props} lastAnswer={answered} darkMode={false} />,
    );
    const before = drawn.length;
    utils.rerender(
      <CollectionCrowd {...props} lastAnswer={answered} darkMode />,
    );
    expect(drawn.length).toBeGreaterThan(before);
    expect(drawn[drawn.length - 1].opts.color).not.toBe(drawn[before - 1].opts.color);
  });
});

describe('settleMoves — a walking bobit is placed at his destination', () => {
  const opts = {
    band: bandFor(false), width: 1000, greeting: new Set<string>(), frozen: false,
    rand: makeRand('rm'),
  };

  it('lands a stage-to-ranks walker on his rank slot', () => {
    const born = initAgents(['a'], opts);
    const walking = { a: startMove(born.a, 640, 1, opts) };
    const settled = settleMoves(walking);
    expect(settled.a).toMatchObject({ x: 640, depth: 1, activity: 'rank' });
  });

  it('lands a ranks-to-stage walker back on the stage', () => {
    const born = initAgents(['a'], opts);
    const walking = { a: startMove(born.a, 300, 0.4, opts) };
    expect(settleMoves(walking).a).toMatchObject({ x: 300, depth: 0.4, activity: 'wander' });
  });

  it('returns the same state when nobody is walking', () => {
    const born = initAgents(['a'], opts);
    expect(settleMoves(born)).toBe(born);
  });

  it('drops a perch or job claim, so the seat is not held for good', () => {
    const born = initAgents(['a'], opts);
    const walking = { a: { ...startMove(born.a, 500, 0.4, opts), perchId: 'branch' } };
    const settled = settleMoves(walking);
    expect(settled.a.perchId).toBeUndefined();
    const after = assignPerch(settled, [{ id: 'branch', left: 480, right: 520, y: 40 }], opts);
    expect(after.a.perchId).toBe('branch');
  });
});
