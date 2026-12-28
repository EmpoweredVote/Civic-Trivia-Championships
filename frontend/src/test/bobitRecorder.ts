import type { Joints } from '@empoweredvote/ev-ui/bobit';

/**
 * Records every figure the Bobit engine is asked to draw, so a dom test can say WHICH POSE was
 * drawn rather than only that a repaint happened (the canvas is a recording stub). Used from a
 * `vi.mock('@empoweredvote/ev-ui/bobit', ...)` factory: `wrapBobit(actual)` returns the real
 * module with `draw` and `createLayer().add` passing through after noting their joints.
 */
export interface DrawnFigure {
  joints: Joints;
  opts: Record<string, unknown>;
}

export const drawn: DrawnFigure[] = [];

export function resetDrawn(): void {
  drawn.length = 0;
}

type Mod = typeof import('@empoweredvote/ev-ui/bobit');

export function wrapBobit(actual: Mod): Mod {
  return {
    ...actual,
    draw: ((ctx, joints, cfg, opts) => {
      drawn.push({ joints, opts: { ...(opts ?? {}) } });
      return actual.draw(ctx, joints, cfg, opts);
    }) as Mod['draw'],
    createLayer: ((canvas, options) => {
      const layer = actual.createLayer(canvas, options);
      return {
        ...layer,
        add: (joints, cfg, opts) => {
          drawn.push({ joints, opts: { ...(opts ?? {}) } });
          return layer.add(joints, cfg, opts);
        },
        begin: () => layer.begin(),
        end: () => layer.end(),
      };
    }) as Mod['createLayer'],
  };
}
