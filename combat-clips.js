import {progress} from './combat-v2/phase.js'
import { changing } from "./cavalry.js";
import { ease } from "./motion.js";

// Normalized contact markers in the authored takes. 06 is a shield strike.
// Never use rendering order, wall time or a random generator to pick a variant.
const contact = [
  0,
  18 / 30,
  19 / 30,
  20 / 30,
  15 / 25,
  15 / 25,
  19 / 35,
  16 / 55,
  26 / 40,
  26 / 40,
  0,
  12 / 15,
  0,
  11 / 15,
  15 / 30,
  14 / 40,
  25 / 75,
  15 / 40,
  39 / 75,
  39 / 75,
  29 / 40,
  28 / 40,
  29 / 40,
  32 / 40,
  30 / 40,
  39 / 75,
  39 / 75,
  29 / 40,
  31 / 40,
];
const clip = (n) => "Act_" + String(n).padStart(2, "0");
const wrap = (t) => t - Math.floor(t);

// Render-only rank inference. Bracing itself is decided by the simulation.
export function pikeRank(u, units, braced) {
  if (u.k !== 1 || !braced) return null;
  const c = u.sign * Math.cos(u.a),
    s = u.sign * Math.sin(u.a);
  let danger = 0,
    rear = 0;
  for (const v of units) {
    if (!v.hp || u === v) continue;
    const dx = v.x - u.x,
      dz = v.z - u.z;
    const front = dx * c + dz * s,
      across = Math.abs(dx * s - dz * c);
    if (front <= 0) continue;
    if (v.team === u.team) {
      if (v.k === 1 && Math.cos(u.a - v.a) > 0.8)
        rear = Math.max(
          rear,
          ease((front - 0.35) / 0.55) *
            ease((2.6 - front) / 0.6) *
            ease((1.1 - across) / 0.65),
        );
    } else if (v.mounted && (v.k === 3 || v.k === 4)) {
      danger = Math.max(
        danger,
        ease((10 - front) / 4) * ease((front * 0.6 + 1 - across) / 1.4),
      );
    }
  }
  return danger ? { weight: danger * braced, rear } : null;
}

function overlay(state, n, p, lower, upper = lower) {
  if (Math.max(lower, upper) <= 0.00001) return;
  const time = Math.max(0, Math.min(0.999999, p));
  const name = clip(n);
  state.list = state.list
    .map(([key, at, w]) => [
      key,
      at,
      w * (1 - (key.endsWith("/base") ? lower : upper)),
    ])
    .filter((row) => row[2] > 1e-7);
  if (lower > 0) state.list.push([name + "/base", time, lower]);
  if (upper > 0) state.list.push([name + "/upper", time, upper]);
}

export function combatLayers(state, s, t, gait) {
  const { k, u, m, acting, endTick, pre, rank, transfer } = s;
  if (k > 4 || s.air || s.fall || u.dead || (k >= 3 && !m)) return;
  if (transfer && m) {
    const { n, p } = transfer;
    const seated = n === 29 ? p : 1 - p;
    state.transfer = seated;
    overlay(state, n, p, 1 - ease((seated - 0.9) / 0.1));
    return;
  }
  if (acting?.passing || changing(u)) return;
  if (m && k === 3 && !acting?.swordPose && u.charge) return;
  const { attack } = state;
  if (!rank && !attack) return;
  const age = t - endTick;
  const pick = (first, count, period) =>
    first +
    (((u.idx ?? u.id) + Math.floor(Math.max(0, endTick) / period)) % count);
  const bow = state.bow;
  const sword = !!acting?.swordPose;
  // Count actual crowd displacement as well as the filtered movement clock.
  const speed = Math.max(s.velocity, s.travelSpeed ?? 0);
  const still = 1 - ease((speed - 0.03) / 0.97);
  const step = wrap(t / 50 + (u.idx ?? u.id) * 0.17);
  if (!m && (attack || rank) && speed > 0.03) {
    // Re-evaluate just the locomotion layer, without the planted attack pose.
    const legs = gait(speed).list.filter((row) => row[0].endsWith("/base"));
    state.list = state.list
      .filter((row) => row[0].endsWith("/upper"))
      .concat(legs);
  }
  let rankWeight = 0;
  if (rank) {
    const hold = still * rank.weight * (1 - (s.hit || 0));
    const front = hold * (1 - rank.rear),
      rear = hold * rank.rear;
    rankWeight = hold;
    state.kneel = front;
    state.planted = hold;
    const pulse = (n) =>
      age < 0
        ? contact[n] * (1 + age / pre)
        : contact[n] + ((1 - contact[n]) * age) / 10;
    // Compose the two ranks and the attack directly so each layer sums to one.
    if (hold > 0) {
      state.list = state.list
        .map(([key, at, w]) => [key, at, w * (1 - hold)])
        .filter((row) => row[2] > 1e-7);
      for (const [n, w] of [
        [10, front],
        [12, rear],
      ]) {
        for (const suffix of ["/base", "/upper"]) {
          if (w * (1 - attack) > 0)
            state.list.push([clip(n) + suffix, step, w * (1 - attack)]);
          if (w * attack > 0)
            state.list.push([
              clip(n + 1) + suffix,
              Math.min(0.999999, Math.max(0, pulse(n + 1))),
              w * attack,
            ]);
        }
      }
    }
    if (!attack || hold >= 0.999) return;
  }
  if (!attack) return;
  let n, recovery;
  if (m) {
    // Preserve the six earlier rider clips in rotation, including the original thrust.
    if (sword) [n, recovery] = [pick(27, 3, k === 3 ? 38 : 39), 13];
    else if (bow) [n, recovery] = [pick(25, 3, 56), 7];
    else [n, recovery] = [pick(20, 6, 45), 10];
    if (n === (sword ? 29 : bow ? 27 : 25)) return;
  } else if (k === 0) [n, recovery] = [(u.stroke?.end === endTick ? u.stroke.clip : pick(1, 6, 43)), 13];
  else if (k === 1) [n, recovery] = [(u.stroke?.end === endTick ? u.stroke.clip : pick(7, 3, 48)), 10];
  else if (bow) [n, recovery] = [pick(18, 2, 58), 7];
  else [n, recovery] = [pick(14, 4, 40), 13];
  const hit = contact[n];
  const p =
    age < 0
      ? hit * progress(u.stroke, endTick, age, pre)
      : hit + ((1 - hit) * age) / recovery;
  const strength = attack * (1 - rankWeight);
  const upper = !m && bow ? 1 - ease((speed - 0.15) / 1.75) : 1;
  if (k === 1) state.planted = (state.planted ?? 0) + strength * still;
  overlay(state, n, p, strength * (m ? 1 : still), strength * upper);
}
