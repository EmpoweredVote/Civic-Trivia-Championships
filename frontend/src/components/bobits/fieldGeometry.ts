import type { Animation, DrawOpts, Pose } from '@empoweredvote/ev-ui/bobit';

/**
 * A pose variant: which arm a per-side loop reaches with (`greet`, `carryGrip`, `highfive`)
 * and, for `greet`, how fast it waves.
 */
export interface AnimVars { hand?: 'R' | 'L'; hz?: number; }

/**
 * `anim.frame(t, v)`. The engine's loops take the variant as an optional second argument, but
 * ev-ui's type declarations only declare `frame(t)`, so every call that passes one goes
 * through here rather than casting at each call site.
 */
export function poseAt(anim: Animation, t: number, v?: AnimVars): Pose {
  return (anim.frame as (t: number, v?: AnimVars) => Pose).call(anim, t, v);
}

/**
 * One inhabitant of a BobitField. Positions are in field space (CSS px from the field's own
 * top-left), not page coordinates -- the field is a single canvas and everything inside it
 * shares one coordinate system.
 */
export interface FieldFigure {
  id: string;
  anim: string;
  color: string;
  /** Absolute px in field space. Ignored when `xFrac` is set. */
  x: number;
  /**
   * 0-1 fraction of the field's measured width, resolved to `x` each frame. Use this for
   * figures that should stay put proportionally as the container resizes -- the old
   * BobitCanvas took fractions, and a rail spanning 100% of a responsive column needs them.
   */
  xFrac?: number;
  /** px from the field's top to this figure's ground-contact line (feet, or seat when seated). */
  groundY: number;
  scale: number;
  flip?: boolean;
  /** Seconds added to the field's shared clock, so figures don't move in lockstep. */
  phase?: number;
  shadow?: boolean;
  /** Gates the destructive hold gesture. Collection bobits set this false -- a poof there
   *  means "you got this wrong", never something the player can do on purpose. */
  poofable?: boolean;
  greetable?: boolean;
  /**
   * What this figure plays while greeting (hovered, or within the greet linger). Defaults to
   * `greet`, or `greetseat` when its own pose is seated. ev-figures.js carries the same field
   * on its stand specs (`A[spec.hoverAnim || 'greet']`).
   *
   * A `hoverAnim` MUST match its base anim's seatedness: `figureBounds` and the ink probe
   * measure from the BASE key while `paint` positions with the RESOLVED one, so a seated
   * figure given a standing `hoverAnim` would be drawn ~104 units (the standing/seated pelvis
   * difference) away from its own hit box. No current caller does this — the field is newly
   * public, so this is a latent trap rather than a live bug.
   */
  hoverAnim?: string;
  props?: DrawOpts;
  /**
   * Pose variant, passed to `Animation.frame(t, v)`.
   *
   * Distinct from `props`, which is `DrawOpts` and decorates a figure with objects (a book, a
   * cane, a quiz card). `vars` changes the POSE itself -- which arm a per-side animation
   * reaches with. `greet`, `carryGrip` and `highfive` all take `{ hand }`.
   *
   * Figures drawn on their own canvas (BobitTrophyCarry) call `frame(t, v)` directly; before
   * this field, a figure on the shared field had no way to say the same thing.
   */
  vars?: AnimVars;
}

/**
 * Pelvis height above the ground-contact point, in rig units at scale 1. Standing poses plant
 * their feet ~112 below the pelvis; seated poses barely lift off the seat. These are the same
 * two constants ev-figures.js uses (feetY - 112 * S and feetY - 8 * S).
 *
 * 'rope' is deliberately absent: that figure hangs in mid-air from his hands and has no ground
 * contact at all, so neither offset describes him -- his mode positions him directly.
 * 'paddleball' is a standing idle despite sitting among the seated poses in the rig's ORDER.
 */
const SEATED = new Set(['sit', 'read', 'greetseat', 'witsend']);

export function pelvisOffset(anim: string): number {
  return SEATED.has(anim) ? 8 : 112;
}

/** Resolves `xFrac` against a measured field width, leaving plain `x` figures untouched. */
export function resolveX(figures: FieldFigure[], width: number): FieldFigure[] {
  if (!figures.some(f => f.xFrac !== undefined)) return figures;
  return figures.map(f => (f.xFrac === undefined ? f : { ...f, x: f.xFrac * width }));
}

/**
 * Paint order: further-back figures first, so a nearer figure overlaps them. Array.prototype
 * .sort is stable in every engine we target, so equal groundY keeps insertion order and a
 * cast's declared order still reads left to right.
 */
export function sortByDepth(figures: FieldFigure[]): FieldFigure[] {
  return [...figures].sort((a, b) => a.groundY - b.groundY);
}

// Generous enough to contain a raised wave arm and a head, tight enough to be a useful
// candidate filter before the ink check. Derived from the 30x90-unit box BobitCanvas used
// for its click target, widened slightly because that box clipped splayed limbs.
const HALF_W = 34;
const ABOVE_PELVIS = 96;

export function figureBounds(f: FieldFigure) {
  const pelvis = f.groundY - pelvisOffset(f.anim) * f.scale;
  return {
    left: f.x - HALF_W * f.scale,
    right: f.x + HALF_W * f.scale,
    top: pelvis - ABOVE_PELVIS * f.scale,
    bottom: f.groundY + 10 * f.scale,
  };
}

/**
 * A scene prop standing on the field. Not a figure: it has no pose and no hit box, and the
 * pointer never finds it.
 */
export interface FieldProp {
  id: string;
  kind: 'cannon' | 'tableau';
  x: number;
  /** px from the field's top to the prop's ground contact line. */
  groundY: number;
  scale: number;
  flip?: boolean;
  /** Degrees from horizontal for a cannon barrel; negative is nose-up. */
  angle?: number;
  /** 0-1 for a tree that is still sprouting. Ignored by every other kind. */
  grow?: number;
  /** Which stack a `tableau` prop draws, and how many of its lines are standing. */
  side?: 'left' | 'right';
  built?: number;
  /** Foliage colour for the tableau's one string line. Theme-derived, never fixed. */
  leafColor?: string;
  /**
   * The tableau line currently being raised, and how far into its build it is.
   *
   * Typed loosely here on purpose: `fieldGeometry` is the rig's own module and must not take
   * a dependency on the collection feature. The tableau's draw narrows it.
   */
  site?: { line: unknown; t: number } | null;
  /**
   * Body colour. Supplied by the caller because only it knows the theme -- a fixed dark barrel
   * is all but invisible against a dark-mode background, which is how it first shipped.
   */
  color?: string;
}

/** A transient visual effect: a puff of smoke or a flash. Not a figure and not a prop. */
export interface FieldEffect {
  id: string;
  kind: 'smoke' | 'flash';
  x: number;
  y: number;
  /** Seconds since it began. */
  t: number;
  spread: number;
  color?: string;
}

/**
 * A walkable/climbable ledge in field space. Declared now, consumed by nothing yet -- the seam
 * exists so the later unlockable platforms, toys and buildings can be added without reworking
 * how figures are positioned.
 */
export interface Surface {
  id: string;
  left: number;
  right: number;
  y: number;
  /**
   * Where a figure arrives at this surface and leaves it from, if that is not the middle.
   *
   * A branch is climbed at the TRUNK, not at its midpoint: `assignPerch` walks the climber to
   * this x at floor level and the climb goes straight up from it. Absent means "the middle",
   * which is what the in-band one-branch tree wants and how it behaved before this existed.
   */
  rootX?: number;
}

/**
 * Which animation key a figure paints with this frame. Seatedness is passed in rather than
 * looked up so this stays pure and free of a dependency on the animation registry.
 */
export function resolveAnimKey(f: FieldFigure, greeting: boolean, isSeated: boolean): string {
  if (!greeting) return f.anim;
  if (f.hoverAnim) return f.hoverAnim;
  return isSeated ? 'greetseat' : 'greet';
}
