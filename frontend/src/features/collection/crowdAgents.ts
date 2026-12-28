/**
 * Per-bobit autonomous state for the living floor.
 *
 * Composes `wanderReducer` rather than replacing it: that module already owns the walk cycle,
 * the pause beat, the turn at the bounds and the pairwise separation, and all of it is tested.
 * What is added here is DEPTH (so the crowd is not a single line), an ACTIVITY (so the scene
 * director can take an agent off autopilot), and walked transitions between the stage and the
 * standing ranks.
 *
 * Pure and immutable, like every other reducer here. Randomness is injected so a room is
 * reproducible under test.
 */
import { initWander, wanderAdvance } from '../../components/bobits/wanderReducer';
import type { Wanderer, WanderState, Rand } from '../../components/bobits/wanderReducer';
import { slotOrder } from './crowdIdentity';
import { CROWD_CAP, stageBounds } from './crowdLayout';
import type { CrowdBand } from './crowdLayout';

/**
 * `wander` roams the stage. `rank` stands at a home slot. `moving` is walking between the two
 * -- the state that makes "no bobit ever teleports" true rather than merely intended. `perch`
 * is sitting on a Surface, off the floor entirely, and `climbing`/`descending` are how he gets
 * there and back: the vertical half of the same promise. Going straight from `moving` to
 * `perch` is a teleport, and at the margin tree's 600px it is a visible one.
 */
export type Activity =
  | 'wander' | 'rank' | 'moving' | 'climbing' | 'descending' | 'perch'
  // The worksite. A bobit hauling a line in, heaving it upright, or lashing it on.
  | 'hauling' | 'raising' | 'lashing';

/** What one worker does on a job. A line needs two or three of these. */
export type JobRole = 'hauler' | 'steadier' | 'lasher';

export interface Agent extends Wanderer {
  /** 0 = front of the stage (nearest), 1 = back. */
  depth: number;
  activity: Activity;
  /** Where a `moving` agent is walking to. Meaningless otherwise, but always defined. */
  targetX: number;
  targetDepth: number;
  /** Where the current move started, so it can be interpolated rather than chased. */
  fromX: number;
  fromDepth: number;
  /** Seconds elapsed into the current move, and how long it lasts. */
  moveT: number;
  moveDur: number;
  /**
   * The Surface this agent is sitting on, or WALKING TO. Claimed at the moment he sets off, so
   * two bobits can never be sent to the same branch, and held until he climbs down.
   */
  perchId?: string;
  /** Seconds spent perched, so he eventually comes down again. */
  perchT?: number;
  /** Seconds into the current climb, up or down. */
  climbT?: number;
  /** How long this climb takes, from `climbDurFor`. Set by whoever starts the climb. */
  climbDur?: number;
  /**
   * The climb's endpoints, in the coordinates of the canvas the Surface lives in.
   *
   * Recorded by `assignPerch`, which is the only place holding the Surface, so nothing
   * downstream has to reconstruct them -- and therefore nothing downstream can reconstruct
   * them differently.
   */
  climbFromY?: number;
  climbToY?: number;
  climbFromX?: number;
  climbToX?: number;
  /**
   * The line this agent is building, as `job:<side>:<n>`.
   *
   * Claimed the instant he sets off walking to the site -- the same discipline `perchId` uses
   * for a branch, and for the same reason: two jobs must never recruit the same bobit. Held
   * until `releaseJob`.
   *
   * It CARRIES ITS SIDE because `canvasOf` has no other way to know which stack a worker is
   * on. A line under construction has no Surface yet, so there is no list to look him up in,
   * and a partition that has to guess is not a partition.
   */
  jobId?: string;
  jobRole?: JobRole;
  /** Seconds this agent has been on the job. */
  jobT?: number;
}

export type AgentState = Record<string, Agent>;

export interface AgentOpts {
  band: CrowdBand;
  /** Measured field width in px. */
  width: number;
  /** Ids currently greeting -- hovered, or inside the greet linger. These hold still. */
  greeting: ReadonlySet<string>;
  /** The room is stunned: nothing moves, poses included. */
  frozen: boolean;
  rand: Rand;
}

/** px/s a transitioning agent walks at, matching the wander stroll so the gait reads right. */
const MOVE_UNITS_PER_SEC = 100;

/**
 * Shortest a station change may take, in seconds.
 *
 * A move used to advance by horizontal distance alone, which made a change of DEPTH with no
 * change of x complete on its first frame -- the agent snapped between the stage and the ranks
 * in one tick. On screen that is a figure jumping vertically, and it is what "odd watching them
 * walk up and down" was: not a walk at all, a teleport with a walk cycle either side of it.
 *
 * Moves are timed now rather than chased, and never finish faster than this, so even a purely
 * vertical change reads as somebody strolling upstage.
 */
export const MOVE_MIN_SEC = 1.4;

/** Ease in and out, so a bobit leans into a walk and settles out of it instead of snapping. */
function smoothstep(k: number): number {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
}

/**
 * Begin a walk to a new station. Duration comes from the real 2D distance -- horizontal plus
 * the vertical the depth change actually covers -- so a long walk takes longer, with a floor.
 */
export function startMove(
  a: Agent, targetX: number, targetDepth: number, opts: AgentOpts,
): Agent {
  const { top, bottom } = stageBounds(opts.band);
  const dx = targetX - a.x;
  const dy = (targetDepth - a.depth) * (bottom - top);
  const dist = Math.hypot(dx, dy);
  const speed = MOVE_UNITS_PER_SEC * opts.band.scale;
  return {
    ...a,
    activity: 'moving',
    fromX: a.x,
    fromDepth: a.depth,
    targetX,
    targetDepth,
    moveT: 0,
    moveDur: Math.max(MOVE_MIN_SEC, speed > 0 ? dist / speed : MOVE_MIN_SEC),
    dir: dx >= 0 ? 1 : -1,
  };
}

export function initAgents(ids: string[], opts: AgentOpts): AgentState {
  const { width, rand } = opts;
  // Spread across the width rather than stacking at 0: a room that starts as a pile takes
  // several seconds of separation pressure to look like a room.
  // Direction is RANDOM per bobit, not alternating by index. Alternating makes every adjacent
  // pair walk straight at each other, so the room resolves into evenly spaced couples who meet,
  // yield and stand there -- fifteen little standoffs in a row. It was invisible while the
  // separation check was oscillating; fixing that made it obvious.
  const seeds = ids.map((id, i) => ({
    id,
    x: ((i + 0.5) / Math.max(1, ids.length)) * width,
    dir: (rand() < 0.5 ? -1 : 1) as 1 | -1,
  }));
  const wander = initWander(seeds, rand);

  const out: AgentState = {};
  for (const id of ids) {
    const w = wander[id];
    out[id] = {
      ...w,
      depth: rand(),
      activity: 'wander',
      targetX: w.x,
      targetDepth: 0,
      fromX: w.x,
      fromDepth: 0,
      moveT: 0,
      moveDur: MOVE_MIN_SEC,
    };
  }
  return out;
}

/**
 * The bobit standing nearest a mark, for a scene that needs somebody already in the room.
 *
 * A set piece with a `host` role was casting a synthetic id, because `castOverrides` defaulted
 * to `{}` and nothing ever passed one. That made the cannon's host a phantom: an extra bobit
 * who materialised at t=0 with no entrance, did the whole routine and vanished at t=10.6, so
 * the newcomer's welcoming high-five was with a stranger who was never a resident.
 *
 * Ranked bobits are skipped -- they stand at the back, and a host is somebody on stage. Ties
 * break by id so casting is deterministic and a replay looks the same twice.
 *
 * Returns null when there is genuinely nobody, which is a real case: the cannon fires at
 * ordinal 1, so a player whose only bobit is away in another scene has no one to cast. The
 * caller keeps the synthetic fallback for that.
 */
export function nearestAgent(
  state: AgentState, x: number, exclude: ReadonlySet<string> = new Set(),
): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const id of Object.keys(state).sort()) {
    if (exclude.has(id)) continue;
    const a = state[id];
    if (a.activity === 'rank') continue;
    const d = Math.abs(a.x - x);
    if (d < bestD) { best = id; bestD = d; }
  }
  return best;
}

/**
 * Take the positions a finished scene handed back and stand those agents on them.
 *
 * An agent is seeded at the centre of the band when his resident first appears, because at that
 * moment there is nowhere better to put him. A bobit arriving through an entrance spends that
 * whole time drawn from his ACTOR, so the seed is invisible -- right up until the scene ends and
 * he is drawn from his agent again, a band's width from where his entrance left him.
 *
 * The move is cleared as well as the position: an agent left `moving` interpolates from `fromX`
 * towards `targetX`, so writing x alone would let the next frame walk him straight back.
 */
export function placeReleased(
  state: AgentState, released: readonly { agentId: string; x: number }[],
): AgentState {
  if (released.length === 0) return state;

  let out: AgentState | null = null;
  for (const { agentId, x } of released) {
    const a = state[agentId];
    // Roles a scene invented rather than cast -- the cannon's host -- have no agent to place.
    if (!a) continue;
    out ??= { ...state };
    out[agentId] = {
      ...a,
      x,
      fromX: x,
      targetX: x,
      activity: 'wander',
      moveT: 0,
      moveDur: 0,
    };
  }
  return out ?? state;
}

/** Seconds a bobit stays up the tree before climbing down. */
export const PERCH_DWELL_SEC = 26;

/**
 * Send one idle bobit to an empty branch.
 *
 * Perching is a DESTINATION, not a stunt (spec): somebody with nothing else to do walks to the
 * tree and climbs it, and the room is quieter by one. Perched bobits also leave the floor's
 * separation budget -- `agentsAdvance` only feeds `wander` agents to `wanderAdvance` -- so the
 * tree buys back a little stage room as well.
 *
 * He WALKS. The branch is claimed the instant he sets off, which is what stops two bobits being
 * sent to a one-bobit branch, but he does not reach it until his move completes. Putting him
 * straight into the tree would be a teleport, and "no bobit ever teleports" is the one rule the
 * spec restates as load-bearing.
 *
 * Capacity is one per Surface. With a single branch that means one bobit up the tree at a time,
 * which is what keeps it an event rather than a queue.
 */
export function assignPerch(
  state: AgentState,
  surfaces: readonly { id: string; left: number; right: number; y: number; rootX?: number }[],
  opts: AgentOpts,
  /**
   * The floor line of the canvas these surfaces are in, in that canvas's coordinates.
   *
   * NOT derivable from `opts.band`: the margin tree's floor is its own canvas's height, ~868px,
   * while the band's is 90. Defaulted to the band's, which is where the in-band tree's one
   * branch has always been measured from.
   */
  floorY: number = stageBounds(opts.band).bottom,
): AgentState {
  if (surfaces.length === 0) return state;

  const claimed = new Set<string>();
  for (const id of Object.keys(state)) {
    const p = state[id].perchId;
    if (p) claimed.add(p);
  }
  const free = surfaces.find(s => !claimed.has(s.id));
  if (!free) return state;

  // Only somebody genuinely idle. A ranked bobit stands at his home slot on purpose, one that
  // is `moving` is already going somewhere, and one the director has cast is mid-scene.
  const candidates = Object.keys(state)
    .filter(id => state[id].activity === 'wander' && !state[id].perchId)
    .sort();
  if (candidates.length === 0) return state;

  // Where he ARRIVES: the branch's trunk-side end, because a branch is climbed at the trunk.
  // Walking him to the midpoint instead would send him up through open air beside it. Absent
  // `rootX` means the middle, which is what the one-branch in-band tree wants.
  const mid = (free.left + free.right) / 2;
  const arrive = free.rootX ?? mid;
  let best = candidates[0];
  let bestD = Math.abs(state[best].x - arrive);
  for (const id of candidates) {
    const d = Math.abs(state[id].x - arrive);
    if (d < bestD) { best = id; bestD = d; }
  }
  // The walk is to the branch's x at floor level, at the room's own walking speed -- startMove
  // derives that from `opts.band.scale`, so a fabricated band here would send him across the
  // room five times too fast. Only the move's completion puts him in the tree.
  const walking = startMove(state[best], arrive, 0, opts);
  return {
    ...state,
    [best]: {
      ...walking,
      perchId: free.id,
      // Both endpoints AND the duration, recorded here because this is the only place holding
      // the Surface. Nothing downstream has to reconstruct them, so nothing downstream can
      // reconstruct them differently.
      climbFromX: arrive,
      climbToX: mid,
      climbFromY: floorY,
      climbToY: free.y,
      climbDur: climbDurFor(free.y - floorY),
    },
  };
}

/**
 * Cast a crew for one line.
 *
 * ALL OR NOTHING. A half-cast crew means a beam raising itself with one bobit watching, which
 * reads as a bug rather than as a short-handed site -- so if there are not enough idle bobits
 * the job simply does not start this frame and tries again next.
 *
 * Claimed with exactly the discipline `assignPerch` uses for a branch: the claim lands the
 * instant they set off walking, which is what stops two jobs recruiting the same bobit, and it
 * is held until `releaseJob`. The failure mode of releasing early is already understood here:
 * a branch released early gets two occupants.
 *
 * They WALK to the site. "No bobit ever teleports" is the one rule the spec restates as
 * load-bearing, and at a tableau's height a teleport is a very visible one.
 */
export function assignJob(
  state: AgentState, jobId: string, roles: readonly JobRole[],
  atX: number | readonly number[], opts: AgentOpts,
): AgentState {
  // One station per role, or the same spot for everybody. A single muster point was the
  // original shape and it put the whole crew on one pixel, which meant every worker but one
  // snapped to his real station on the frame the canvas took them over.
  const stations = typeof atX === 'number'
    ? roles.map(() => atX)
    : roles.map((_, i) => atX[i] ?? atX[atX.length - 1] ?? 0);
  const muster = stations.reduce((sum, x) => sum + x, 0) / Math.max(1, stations.length);

  const free = Object.keys(state)
    .filter(id => state[id].activity === 'wander' && !state[id].perchId && !state[id].jobId)
    .sort();
  if (free.length < roles.length) return state;

  // Nearest first, so the crew that turns up is the one that was already standing there.
  const picked = [...free]
    .sort((a, b) => Math.abs(state[a].x - muster) - Math.abs(state[b].x - muster))
    .slice(0, roles.length);

  // Both lists sorted by x and matched in order. In one dimension that is the pairing with the
  // least total walking, and -- the part you can actually see -- it is the one where no two
  // workers cross paths on the way to the site.
  const byX = [...picked].sort((a, b) => state[a].x - state[b].x);
  const roleOrder = roles.map((_, i) => i).sort((a, b) => stations[a] - stations[b]);

  const out = { ...state };
  byX.forEach((id, i) => {
    const r = roleOrder[i];
    out[id] = {
      ...startMove(state[id], stations[r], 0, opts),
      jobId,
      jobRole: roles[r],
      jobT: 0,
    };
  });
  return out;
}

/** Hand the whole crew back to the floor. Only called when the line is permanent. */
export function releaseJob(state: AgentState, jobId: string): AgentState {
  let out: AgentState | null = null;
  for (const id of Object.keys(state)) {
    if (state[id].jobId !== jobId) continue;
    out ??= { ...state };
    out[id] = {
      ...state[id],
      activity: 'wander',
      jobId: undefined,
      jobRole: undefined,
      jobT: undefined,
    };
  }
  return out ?? state;
}

export function agentsAdvance(state: AgentState, dt: number, opts: AgentOpts): AgentState {
  if (opts.frozen) return state;

  const ids = Object.keys(state);
  const out: AgentState = {};

  // Only the wandering subset goes through wanderAdvance, which means separation is computed
  // among stage agents alone -- exactly right, since ranked agents stand behind them and a
  // rank is allowed to be shoulder to shoulder.
  const wanderIn: WanderState = {};
  for (const id of ids) if (state[id].activity === 'wander') wanderIn[id] = state[id];

  const wanderOut = wanderAdvance(wanderIn, dt, {
    width: opts.width,
    scale: opts.band.scale,
    greeting: opts.greeting,
    rand: opts.rand,
  });

  for (const id of ids) {
    const a = state[id];

    if (a.activity === 'wander') {
      out[id] = { ...a, ...wanderOut[id] };
      continue;
    }

    if (a.activity === 'rank') {
      out[id] = a;
      continue;
    }

    // On the worksite. Position and pose both come from the build sequence, which reads the
    // same clock this advances -- so nothing here touches `x`. Held out of `wanderAdvance`
    // for the same reason a director's cast is: two writers fighting over one position is how
    // a figure comes to be in two places at once.
    if (a.activity === 'hauling' || a.activity === 'raising' || a.activity === 'lashing') {
      out[id] = { ...a, jobT: (a.jobT ?? 0) + dt };
      continue;
    }

    if (a.activity === 'climbing' || a.activity === 'descending') {
      // `climbDur` is always set by whoever started the climb -- assignPerch on the way up, the
      // dwell expiry on the way down -- so there is nothing to recompute here. A fallback would
      // be a second opinion about the same climb, which is how two readers come to disagree.
      const dur = a.climbDur ?? CLIMB_MIN_SEC;
      const climbT = (a.climbT ?? 0) + dt;
      if (climbT >= dur) {
        if (a.activity === 'climbing') {
          // Seated at last. `perchT` starts the dwell clock; from here his position comes from
          // the Surface rather than from the climb.
          out[id] = {
            ...a, activity: 'perch', perchT: 0, climbT: undefined, climbDur: undefined, t: 0,
          };
        } else {
          // Feet down. Only NOW is the branch released, or a second climber claims a taken limb.
          out[id] = {
            ...a, activity: 'wander', perchId: undefined, perchT: undefined,
            climbT: undefined, climbDur: undefined,
            climbFromX: undefined, climbToX: undefined,
            climbFromY: undefined, climbToY: undefined,
            t: 0,
          };
        }
        continue;
      }
      out[id] = { ...a, climbT, climbDur: dur };
      continue;
    }

    if (a.activity === 'perch') {
      const perchT = (a.perchT ?? 0) + dt;
      if (perchT >= PERCH_DWELL_SEC) {
        // Down he CLIMBS. Flipping straight to 'wander' dropped him from the branch to the
        // floor in one frame, which is the same teleport the ascent had, in reverse. The branch
        // stays claimed until his feet are down.
        const fromY = a.climbToY ?? 0;
        const toY = a.climbFromY ?? 0;
        out[id] = {
          ...a,
          activity: 'descending',
          perchT: undefined,
          climbT: 0,
          climbDur: climbDurFor(toY - fromY),
          // Reversed: he starts where he sat and ends where he set off from.
          climbFromX: a.climbToX, climbToX: a.climbFromX,
          climbFromY: fromY, climbToY: toY,
          t: 0,
        };
      } else {
        out[id] = { ...a, perchT };
      }
      continue;
    }

    // 'moving': a TIMED walk between stations, interpolated from where it began. Timed rather
    // than chased so a change of depth alone still takes a walk's worth of seconds instead of
    // completing on its first frame.
    if (opts.greeting.has(id)) { out[id] = a; continue; }

    const moveT = a.moveT + dt;
    if (moveT >= a.moveDur) {
      out[id] = {
        ...a,
        x: a.targetX,
        depth: a.targetDepth,
        // A bobit who set off for a branch CLIMBS it now that he is standing under it. He used
        // to be placed on it outright, which at the in-band tree's 50px looked like a step and
        // at the margin tree's 600 is a figure blinking into the canopy.
        // Otherwise: targetDepth 1 is the ranks, anything shallower a return to the stage.
        // A bobit who set off for a JOB starts work now that he is standing at the site. The
        // build sequence takes over his position from here, and `canvasOf` hands him to his
        // stack's canvas -- continuous, because that canvas's floor is this same floor line.
        activity: a.jobId
          ? 'hauling'
          : a.perchId ? 'climbing' : (a.targetDepth >= 1 ? 'rank' : 'wander'),
        jobT: a.jobId ? 0 : a.jobT,
        perchT: a.perchId ? undefined : a.perchT,
        climbT: a.perchId ? 0 : a.climbT,
        moveT: a.moveDur,
        t: 0,
      };
      continue;
    }
    const k = smoothstep(moveT / a.moveDur);
    out[id] = {
      ...a,
      moveT,
      x: a.fromX + (a.targetX - a.fromX) * k,
      depth: a.fromDepth + (a.targetDepth - a.fromDepth) * k,
    };
  }

  return out;
}

/**
 * Re-spread a room across a new width, proportionally.
 *
 * Agents are seeded before the field has measured itself, so they are laid out against the
 * NOMINAL band width and then live in a canvas that is a different size -- which left a
 * full-bleed desktop band with its whole crowd bunched into the left two thirds. Also covers
 * an actual resize, where the alternative is everyone clinging to the old edge.
 *
 * Proportional, so the room keeps its shape rather than being reshuffled.
 */
export function rescaleTo(state: AgentState, fromWidth: number, toWidth: number): AgentState {
  if (!(fromWidth > 0) || !(toWidth > 0)) return state;
  const k = toWidth / fromWidth;
  if (Math.abs(k - 1) < 0.02) return state;      // ignore sub-pixel jitter from the observer
  const out: AgentState = {};
  for (const id of Object.keys(state)) {
    const a = state[id];
    out[id] = { ...a, x: a.x * k, fromX: a.fromX * k, targetX: a.targetX * k };
  }
  return out;
}

/**
 * Reduced motion: put every walking agent at the end of its walk.
 *
 * Nothing advances `moveT` under reduced motion, so a bobit sent between the stage and the
 * ranks would otherwise stand where he set off, drawn in a stroll pose that goes nowhere
 * forever. Lands exactly where `agentsAdvance` would land him at the end of an ordinary move
 * (no perch or job exists to hand him on to, because neither is ever assigned in this mode).
 * Returns the SAME reference when nobody is walking.
 */
export function settleMoves(state: AgentState): AgentState {
  let out: AgentState | null = null;
  for (const id of Object.keys(state)) {
    const a = state[id];
    if (a.activity !== 'moving') continue;
    out ??= { ...state };
    out[id] = {
      ...a,
      x: a.targetX,
      depth: a.targetDepth,
      activity: a.targetDepth >= 1 ? 'rank' : 'wander',
      moveT: a.moveDur,
      t: 0,
      // A walk already under way when reduced motion came on may have been heading for a perch
      // or a job. Neither can be honoured without a loop, and a claim left set would hold the
      // seat for good once motion resumes (`assignPerch` skips and counts it).
      perchId: undefined,
      perchT: undefined,
      jobId: undefined,
      jobRole: undefined,
      jobT: undefined,
    };
  }
  return out ?? state;
}

/** Which rig animation an agent plays from its own activity alone. */
export function agentAnim(a: Agent): string {
  if (a.activity === 'perch') return 'sit';
  // The rig's own `climb`: a spiderman wall-climb, limbs ratcheting up one at a time, headTilt
  // 16 so the eyes are on the next hold. Built from REST, so it is STANDING -- which is the
  // point. A seated pose on a beat that leaves the ground draws the figure 104 units from where
  // it was put, and that trap has now been recorded four times in this feature.
  if (a.activity === 'climbing' || a.activity === 'descending') return 'climb';
  // The worksite. Chosen by what each frame function DOES, never by name: `hefty` is the heavy
  // haul with a measured sag onto the weight-bearing leg, `heave` a straight-back hinge that
  // folds deep and lifts. Both are standing poses, which is what a figure positioned from a
  // ground line needs. A fallback only -- `crewAt` overrides these per role and phase.
  if (a.activity === 'hauling') return 'hefty';
  if (a.activity === 'raising') return 'heave';
  if (a.activity === 'lashing') return 'climb';
  if (a.activity === 'rank') return 'standstill';
  if (a.activity === 'moving') return 'stroll';
  return a.phase === 'walk' ? 'stroll' : 'standstill';
}

/**
 * Who wanders and who stands.
 *
 * Recency decides the stage: the bobits you most recently earned are the ones moving around,
 * which is what makes a big room feel like it is still about this match. Note this is the one
 * place grant order is used -- POSITIONS still come from the id-sorted order (see homeSlot),
 * so nothing reflows when a bobit is lost and re-earned.
 */
export function castFor(residents: string[], cast: number): { stage: string[]; rank: string[] } {
  const shown = residents.slice(0, CROWD_CAP);
  if (shown.length <= cast) return { stage: shown, rank: [] };
  return {
    stage: shown.slice(shown.length - cast),
    rank: shown.slice(0, shown.length - cast),
  };
}

/**
 * Where a ranked bobit stands. Depth 1 puts him at the back of the band, behind the stage.
 *
 * Indexed among the RANKED bobits, id-sorted -- not among all residents. Indexing over
 * everyone packs the ranks into the first N slots of a 34-wide row, which put six standing
 * bobits in a rigid line at the far left of the band while twenty-four milled about in the
 * rest of it. It read as a queue, not as a crowd with people at the back. Caught by looking
 * at a screenshot; the unit tests were all satisfied.
 *
 * Still id-sorted, so the ranks stay in a stable, legible order rather than shuffling. When
 * the ranked SET changes, homes shift -- and a bobit whose home moved walks to it, which is
 * what `moving` is for. Nobody teleports.
 */
export function homeSlot(id: string, residents: string[], width: number, ranked?: string[]) {
  const pool = ranked ?? residents;
  const order = slotOrder(pool).slice(0, CROWD_CAP);
  const index = Math.max(0, order.indexOf(id));
  // Spread over the MEASURED width, not band.width -- that is a nominal 1000 used for
  // proportional placement, and positioning real px against it put most of a phone's back row
  // off the right-hand edge of a 340px canvas and squeezed a desktop's into the left 70%.
  // Half-step inset so nobody stands flush against an edge.
  const x = ((index + 0.5) / Math.max(1, order.length)) * width;
  return { x, depth: 1 };
}

/**
 * A point to walk to that is a decent stroll away from where you are, and inside the band.
 * Used when a bobit changes station without a slot of its own to head for.
 */
function strollTarget(x: number, opts: AgentOpts): number {
  const margin = 34 * opts.band.scale;
  const reach = Math.max(60, opts.width * 0.18);
  const dir = x > opts.width / 2 ? -1 : 1;
  const wobble = (opts.rand() - 0.5) * reach;
  return Math.min(opts.width - margin, Math.max(margin, x + dir * reach + wobble));
}

/** The `moving`/`rank` target fields for a home slot, as a spreadable fragment. */
function homeSlotTarget(id: string, residents: string[], width: number, ranked: string[]) {
  const home = homeSlot(id, residents, width, ranked);
  return {
    x: home.x, targetX: home.x, targetDepth: home.depth,
    fromX: home.x, fromDepth: home.depth, moveT: 0, moveDur: MOVE_MIN_SEC,
  };
}

/**
 * Reconcile the agent set with the residents and the cast.
 *
 * Newcomers are born wandering. Anyone who left is dropped. Anyone on the wrong side of the
 * cast line is set WALKING to the right side -- never moved there.
 */
export function syncCast(
  state: AgentState, residents: string[], opts: AgentOpts, cast: number,
): AgentState {
  const { stage, rank } = castFor(residents, cast);
  const onStage = new Set(stage);
  const inRank = new Set(rank);
  const out: AgentState = {};

  for (const id of [...stage, ...rank]) {
    const a = state[id];

    if (!a) {
      // A resident with no agent yet: seed one wandering where he stands.
      const born = initAgents([id], opts)[id];
      out[id] = inRank.has(id)
        ? { ...born, activity: 'rank', depth: 1, ...homeSlotTarget(id, residents, opts.width, rank) }
        : born;
      continue;
    }

    const wantsRank = inRank.has(id);
    const isRanked = a.activity === 'rank' || (a.activity === 'moving' && a.targetDepth >= 1);

    if (wantsRank && !isRanked) {
      const home = homeSlot(id, residents, opts.width, rank);
      out[id] = startMove(a, home.x, home.depth, opts);
      continue;
    }

    if (onStage.has(id) && isRanked) {
      // Comes DOWN to somewhere with floor around it, not straight forward out of its slot:
      // a move with no horizontal travel reads as rising rather than as walking.
      out[id] = startMove(a, strollTarget(a.x, opts), opts.rand() * 0.9, opts);
      continue;
    }

    out[id] = a;
  }

  return out;
}

/** Seconds between cast rotations. Slow on purpose: this is background life, not an event. */
export const ROTATE_EVERY = 20;

/**
 * Swap one ranked bobit onto the stage and one stage bobit back into the ranks.
 *
 * Without this the same faces hold the stage forever and a 90-bobit room looks staffed rather
 * than populated. Both journeys are walked, like every other position change here.
 *
 * `elapsed` is seconds since the last rotation; the caller owns that clock. Returns the SAME
 * reference when nothing happens, so callers can skip work on identity.
 */
export function rotateCast(state: AgentState, elapsed: number, opts: AgentOpts): AgentState {
  if (elapsed < ROTATE_EVERY) return state;

  const ids = Object.keys(state).sort();          // sorted: deterministic under test
  const ranked = ids.filter(id => state[id].activity === 'rank');
  const roaming = ids.filter(id => state[id].activity === 'wander');
  if (!ranked.length || !roaming.length) return state;

  const up = ranked[Math.floor(opts.rand() * ranked.length) % ranked.length];
  const down = roaming[Math.floor(opts.rand() * roaming.length) % roaming.length];

  // Both journeys cross real ground. Sending someone to the x they already stand on makes the
  // walk purely vertical, which reads as floating up or down rather than as ambling somewhere.
  return {
    ...state,
    [up]: startMove(state[up], strollTarget(state[up].x, opts), opts.rand() * 0.9, opts),
    [down]: startMove(state[down], strollTarget(state[down].x, opts), 1, opts),
  };
}

/**
 * mulberry32 -- small, fast, dependency-free, and good enough for scattering a crowd.
 *
 * A null seed falls through to Math.random, which is what production wants. A seed makes a
 * room reproducible, which is what the bench and the screenshot sweep want: a verification
 * pass that cannot reproduce its own input is not a verification pass.
 */
export function makeRand(seed: string | null): Rand {
  if (!seed) return () => Math.random();
  let a = 0;
  for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 0x01000193) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** px/s a bobit climbs a trunk. The ASCENT leg's speed, not the whole climb's. */
export const CLIMB_PX_PER_SEC = 180;
/** Fraction of the climb spent going up the trunk; the rest walks out along the branch. */
export const CLIMB_ASCENT_FRAC = 0.75;
export const CLIMB_MIN_SEC = 0.6;
/**
 * Five seconds, not four: the tallest branch of a 1920x1080 tree is ~600px up, which at
 * CLIMB_PX_PER_SEC over CLIMB_ASCENT_FRAC of the climb is 4.44s. A four-second cap would
 * silently speed the top branch up and break the one property this module promises.
 */
export const CLIMB_MAX_SEC = 5;

/**
 * How long a climb of `dy` pixels takes.
 *
 * Derived, not fixed, so the same function gives sane numbers on a 1920px tree and on the
 * shorter width-bound one a 1280px viewport produces. Sign is ignored: coming down covers the
 * same distance as going up.
 */
export function climbDurFor(dy: number): number {
  const ascent = Math.abs(dy) / CLIMB_PX_PER_SEC;
  return Math.min(CLIMB_MAX_SEC, Math.max(CLIMB_MIN_SEC, ascent / CLIMB_ASCENT_FRAC));
}

/**
 * Where a climber is, as two 0-1 fractions: `up` the trunk, then `out` along the branch.
 *
 * Two legs rather than a diagonal because a tree is climbed at the trunk and then walked out
 * along the limb. A single interpolation from the floor to the branch seat would slide him up
 * through open air, which is the same failure the in-band tree's teleport had, just slower.
 */
export function climbProgress(k: number): { up: number; out: number } {
  const t = Math.max(0, Math.min(1, k));
  if (t <= CLIMB_ASCENT_FRAC) return { up: t / CLIMB_ASCENT_FRAC, out: 0 };
  return { up: 1, out: (t - CLIMB_ASCENT_FRAC) / (1 - CLIMB_ASCENT_FRAC) };
}
