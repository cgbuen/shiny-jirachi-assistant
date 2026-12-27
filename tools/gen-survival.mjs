// Generates src/core/survival-table.ts: the chance of fainting during the run, per player gender, starter and encounter outcome.
// Usage: node tools/gen-survival.mjs [samplesPerOutcome]   (default 100000; the table in the repo was made with the default)
// It is a Monte Carlo simulation with a fixed seed, so it gives the same table every time. The model is written up in the About page
// ("How the risk level is worked out") and SPEC 5.4c. Data: base stats, level-up moves, the rival's party and AI flags from pret/pokeruby
// and Serebii (see the About page for the list and what is unconfirmed).
import { writeFileSync } from 'node:fs';
import { URL, fileURLToPath } from 'node:url';

const SAMPLES = Number(process.argv[2] || 100000);

// ---------- seeded random numbers ----------
let seed = 0x9e3779b9;
function rand() { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (n) => Math.floor(rand() * n);
const pick = (arr) => arr[ri(arr.length)];

// ---------- data ----------
const BASE = {
  Treecko: [40, 45, 35, 65, 55, 70], Torchic: [45, 60, 40, 70, 50, 45], Mudkip: [50, 70, 50, 50, 50, 40],
  Poochyena: [35, 55, 35, 30, 30, 35], Zigzagoon: [38, 30, 41, 30, 41, 60], Wurmple: [45, 45, 35, 20, 30, 20], Wingull: [40, 30, 30, 55, 30, 85],
}; // HP, Atk, Def, SpA, SpD, Spe
// [name, power, accuracy, kind, type]
const T = {
  tackle: ['Tackle', 35, 95, 'p', 'normal'], pound: ['Pound', 40, 100, 'p', 'normal'], scratch: ['Scratch', 40, 100, 'p', 'normal'],
  growl: ['Growl', 0, 100, 'atkdown', 'normal'], leer: ['Leer', 0, 100, 'defdown', 'normal'], string: ['String Shot', 0, 95, 'none', 'bug'],
  water: ['Water Gun', 40, 100, 's', 'water'],
};
const MOVES = {
  Treecko: [T.pound, T.leer], Torchic: [T.scratch, T.growl], Mudkip: [T.tackle, T.growl],
  Poochyena: [T.tackle], Zigzagoon: [T.tackle, T.growl], Wurmple: [T.tackle, T.string], Wingull: [T.growl, T.water],
};
const TYPES = { Treecko: ['grass'], Torchic: ['fire'], Mudkip: ['water'], Poochyena: ['dark'], Zigzagoon: ['normal'], Wurmple: ['bug'], Wingull: ['water', 'flying'] };
const RIVAL = { Mudkip: 'Treecko', Torchic: 'Mudkip', Treecko: 'Torchic' };
// The rival's nature is fixed by its trainer name, species and gender (personality = 0x78 or 0x88 + name hash << 8, nature = personality % 25).
// [boosted stat, lowered stat] in the order Atk, Def, Spe, SpA, SpD. A boy meets May, a girl meets Brendan. Its IVs are all 0.
const RIVAL_NATURE = {
  Boy: { Treecko: [0, 1], Torchic: [4, 0], Mudkip: [3, 2] }, // May: Lonely, Calm, Quiet
  Girl: { Treecko: [4, 0], Torchic: [2, 4], Mudkip: [2, 1] }, // Brendan: Calm, Naive, Hasty
};
const EFF = { water: { fire: 2, water: 0.5, grass: 0.5 } };
const eff = (mv, defTypes) => defTypes.reduce((m, t) => m * ((EFF[mv[4]] || {})[t] ?? 1), 1);

// The encounter model, the same as src/core/score.ts. Outcome order is OUTCOMES there: ZW, Z, W, ZG, ZWG, WG, G, none.
const R101 = [['Poochyena', 0.10], ['Zigzagoon', 0.45], ['Wurmple', 0.45]];
const R103 = [['Poochyena', 0.30], ['Zigzagoon', 0.60], ['Wingull', 0.10]];
const LEVELS = { 101: [2, 3], 103: [2, 4] };
// The grass model, the same as src/core/score.ts: 10 grass tiles on Route 101 and 11 on Route 103, an entry step at 60% of the
// per-step chance (320/2880), the rest at the per-step chance. A shortfall below REQUIRED battles is topped up on Route 101.
const TILES = { 101: 10, 103: 11 }, ENTRY = 0.6, STEP = 320 / 2880, REQUIRED = 3;
const OUTCOME_KEYS = ['ZW', 'Z', 'W', 'ZG', 'ZWG', 'WG', 'G', ''];

// ---------- the battle model ----------
function mon(species, level, fixed) {
  const b = BASE[species], iv = () => (fixed ? 0 : ri(32));
  const na = fixed ? fixed[0] : ri(5), nb = fixed ? fixed[1] : ri(5);
  const mod = (i) => (na === nb ? 100 : i === na ? 110 : i === nb ? 90 : 100);
  const other = (base, i) => Math.floor((Math.floor((2 * base + iv()) * level / 100) + 5) * mod(i) / 100);
  const hp = Math.floor((2 * b[0] + iv()) * level / 100) + level + 10;
  return { species, level, hp, max: hp, atk: other(b[1], 0), def: other(b[2], 1), spe: other(b[5], 2), spa: other(b[3], 3), spd: other(b[4], 4), aStage: 0, dStage: 0 };
}
const stageMul = (s) => (s >= 0 ? (2 + s) / 2 : 2 / (2 - s));
/** Damage of one use. `ai` is the AI's simulated roll (85 to 100): no miss, no crit, used only to ask whether a move would knock out. */
function damage(att, def, mv, ai) {
  if (mv[3] !== 'p' && mv[3] !== 's') return 0;
  if (!ai && ri(100) >= mv[2]) return 0;
  const phys = mv[3] === 'p';
  // A critical hit ignores the attacker's lowered Attack and the defender's raised Defense (pokeruby src/calculate_base_damage.c).
  const crit = !ai && ri(16) === 0;
  const A = Math.max(1, Math.floor((phys ? att.atk : att.spa) * (phys ? stageMul(crit && att.aStage < 0 ? 0 : att.aStage) : 1)));
  const D = Math.max(1, Math.floor(phys ? def.def * stageMul(crit && def.dStage > 0 ? 0 : def.dStage) : def.spd));
  let d = Math.floor(Math.floor(Math.floor(2 * att.level / 5 + 2) * mv[1] * A / D) / 50) + 2;
  if (crit) d *= 2;
  if (TYPES[att.species].includes(mv[4])) d = Math.floor(d * 3 / 2);
  d = Math.floor(d * eff(mv, TYPES[def.species]));
  d = Math.floor(d * (ai ? ai : 85 + ri(16)) / 100);
  return d < 1 ? 1 : d;
}
function applyStatus(mv, target) {
  if (mv[3] === 'atkdown' && ri(100) < mv[2]) target.aStage = Math.max(-6, target.aStage - 1);
  if (mv[3] === 'defdown' && ri(100) < mv[2]) target.dStage = Math.max(-6, target.dStage - 1);
}

// The rival's AI (aiFlags 0x7: CheckBadMove, CheckViability, TryToFaint). Every move starts at 100, the best score wins, ties are random.
const pc = (m) => Math.floor(m.hp * 100 / m.max);
const rnd50 = () => ri(256) < 50; // if_random_less_than 50, a number from 0 to 255
function aiScore(user, target, mv) {
  let score = 100;
  const lvl = (st) => st + 6;
  if (mv[3] === 'atkdown') {
    if (lvl(target.aStage) === 0) return 90;
    if (lvl(target.aStage) !== 6) {
      score -= 1;
      if (!(pc(user) > 90)) score -= 1;
      if (!(lvl(target.aStage) > 3) && !rnd50()) score -= 2;
    }
    if (!(pc(target) > 70)) score -= 2;
    if (!rnd50()) score -= 2; // neither starter's type is in the list that skips this
    return score;
  }
  if (mv[3] === 'defdown') {
    if (lvl(target.dStage) === 0) return 90;
    if (pc(user) < 70) { if (!rnd50()) score -= 2; } else if (!(lvl(target.dStage) > 3)) { if (!rnd50()) score -= 2; }
    if (!(pc(target) > 70)) score -= 2;
    return score;
  }
  if (damage(user, target, mv, 100 - ri(16)) >= target.hp) score += 4; // TryToFaint
  return score;
}
function rivalChoose(rival, me) {
  const moves = MOVES[rival.species];
  const sc = moves.map((m) => aiScore(rival, me, m));
  const best = Math.max(...sc);
  return pick(moves.filter((_, i) => sc[i] === best));
}

/** The rival battle: the player attacks every turn. True when the player is still standing at the end. */
function rivalBattle(me, rival) {
  const mine = MOVES[me.species][0];
  for (let guard = 0; me.hp > 0 && rival.hp > 0 && guard < 100; guard++) {
    const order = me.spe > rival.spe ? [0, 1] : me.spe < rival.spe ? [1, 0] : (ri(2) ? [0, 1] : [1, 0]);
    for (const who of order) {
      if (me.hp <= 0 || rival.hp <= 0) break;
      if (who === 0) rival.hp -= damage(me, rival, mine);
      else { const mv = rivalChoose(rival, me); me.hp -= damage(rival, me, mv); applyStatus(mv, me); }
    }
  }
  return me.hp > 0;
}
/**
 * A wild battle: the player runs every turn (Bulbapedia, Escape, Generation III and IV). At least as fast escapes at once. Otherwise
 * the odds are (floor(speed * 128 / wildSpeed) + 30 * earlier tries) mod 256, with the unmodified Speeds, and a random number from 0 to 255
 * under the odds escapes. A failed try uses up the player's turn, so the wild Pokemon gets a free move.
 */
function wildBattle(me, wild) {
  me.aStage = 0; me.dStage = 0;
  if (me.spe >= wild.spe) return true;
  for (let tries = 0; me.hp > 0 && tries < 100; tries++) {
    const odds = (Math.floor(me.spe * 128 / wild.spe) + 30 * tries) % 256;
    if (ri(256) < odds) return true;
    const mv = pick(MOVES[wild.species]);
    me.hp -= damage(wild, me, mv);
    applyStatus(mv, me);
  }
  return me.hp > 0;
}

// ---------- the run ----------
const roll = (tab) => { let r = rand(); for (const [s, p] of tab) { if ((r -= p) < 0) return s; } return tab[tab.length - 1][0]; };
function sequence() {
  const out = [];
  for (const route of [101, 103]) {
    for (let i = 0; i < TILES[route]; i++) if (rand() < (i === 0 ? ENTRY * STEP : STEP)) out.push([roll(route === 101 ? R101 : R103), route]);
  }
  while (out.length < REQUIRED) out.push([roll(R101), 101, true]); // a top-up battle, met on Route 101 on the way back
  return out;
}
const keyOf = (seq) => [['Zigzagoon', 'Z'], ['Wurmple', 'W'], ['Wingull', 'G']].filter(([s]) => seq.some((e) => e[0] === s)).map(([, c]) => c).join('');

// Sequences per outcome, by rejection, so the rare outcomes get as many samples as the common ones.
const pool = new Map(OUTCOME_KEYS.map((k) => [k, []]));
while ([...pool.values()].some((v) => v.length < SAMPLES)) {
  const seq = sequence();
  const v = pool.get(keyOf(seq));
  if (v.length < SAMPLES) v.push(seq);
}

// The player's starter starts the run at full HP: the game heals it after the opening battle against Poochyena, before any wild grass.
const table = {};
for (const gender of ['Boy', 'Girl']) {
  table[gender] = {};
  for (const starter of ['Treecko', 'Torchic', 'Mudkip']) {
    table[gender][starter] = OUTCOME_KEYS.map((k) => {
      let faint = 0;
      for (const seq of pool.get(k)) {
        const me = mon(starter, 5);
        const rival = mon(RIVAL[starter], 5, RIVAL_NATURE[gender][RIVAL[starter]]);
        // The real order: the grass on the way out (Route 101, then 103), the rival at the north end of Route 103, then any top-up
        // battles on Route 101 on the way back. The starter is not healed between them. Stat stages reset when a battle ends.
        const wild = ([sp, route]) => { const [lo, hi] = LEVELS[route]; return wildBattle(me, mon(sp, lo + ri(hi - lo + 1))); };
        let ok = true;
        for (const e of seq) if (ok && !e[2]) ok = wild(e);
        me.aStage = 0; me.dStage = 0;
        if (ok) ok = rivalBattle(me, rival);
        for (const e of seq) if (ok && e[2]) ok = wild(e);
        if (!ok) faint++;
      }
      return Math.round(faint / SAMPLES * 10000) / 10000;
    });
  }
}

const rows = Object.entries(table).map(([g, byStarter]) =>
  `  ${g}: {\n${Object.entries(byStarter).map(([s, a]) => `    ${s}: [${a.join(', ')}],`).join('\n')}\n  },`).join('\n');
const out = `// Generated by tools/gen-survival.mjs (${SAMPLES} samples per outcome, fixed seed). Do not edit by hand.
import type { Gender, Starter } from './checksum';

/**
 * The chance of fainting somewhere in the run (the rival battle or a wild battle, with no healing), by the player's gender (which
 * decides the rival: a boy meets May, a girl meets Brendan), the starter and the encounter outcome in \`OUTCOMES\` order
 * (Zigzagoon+Wurmple, Zigzagoon, Wurmple, Zigzagoon+Wingull, all three, Wurmple+Wingull, Wingull, none).
 */
export const FAINT_BY_OUTCOME: Record<Gender, Record<Starter, readonly number[]>> = {
${rows}
};
`;
writeFileSync(fileURLToPath(new URL('../src/core/survival-table.ts', import.meta.url)), out);
console.log(out);
