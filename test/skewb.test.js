import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOLVED, SLOTS, MOVES, MOVE_NAMES, applyMove, applyAlg, solve, validate, randomScramble,
} from '../src/skewb.js';

// Independent rotation using Rodrigues' formula, to check the move tables.
function rodrigues(v, axis, deg) {
  const len = Math.hypot(...axis);
  const k = axis.map((x) => x / len);
  const t = (deg * Math.PI) / 180;
  const kv = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
  const cross = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return v.map((x, i) => Math.round(x * Math.cos(t) + cross[i] * Math.sin(t) + k[i] * kv * (1 - Math.cos(t))));
}
const key = (p, n) => p.join(',') + '|' + n.join(',');
const slotIndex = new Map(SLOTS.map((s, i) => [key(s.pos, s.normal), i]));

// Whole-puzzle rotation as a state transform.
function rotatePuzzle(state, axis, deg) {
  const out = Array(30);
  SLOTS.forEach((s, i) => {
    out[slotIndex.get(key(rodrigues(s.pos, axis, deg), rodrigues(s.normal, axis, deg)))] = state[i];
  });
  return out.join('');
}

const AXES = { R: [1, -1, -1], U: [-1, 1, -1], L: [-1, -1, 1], B: [-1, -1, -1] };

test('each move is a clockwise 120-degree turn of the half holding its corner', () => {
  for (const [name, c] of Object.entries(AXES)) {
    const perm = MOVES[MOVE_NAMES.indexOf(name)];
    SLOTS.forEach((s, i) => {
      const inHalf = s.pos.reduce((a, x, j) => a + x * c[j], 0) > 0;
      // Clockwise looking at the corner = negative angle by the right-hand rule.
      const j = inHalf ? slotIndex.get(key(rodrigues(s.pos, c, -120), rodrigues(s.normal, c, -120))) : i;
      assert.equal(perm[j], i, `${name} slot ${i}`);
    });
  }
});

test('moves have order 3 and primes undo them', () => {
  const s = applyAlg(SOLVED, 'R U L B');
  for (const m of ['R', 'U', 'L', 'B']) {
    assert.equal(applyAlg(s, `${m} ${m} ${m}`), s);
    assert.equal(applyAlg(s, `${m} ${m}'`), s);
  }
});

test('the up-front-right corner never moves', () => {
  const ufr = SLOTS.map((sl, i) => [sl, i]).filter(([sl]) => sl.pos.join() === '1,1,1').map(([, i]) => i);
  assert.equal(ufr.length, 3);
  for (const p of MOVES) for (const i of ufr) assert.equal(p[i], i);
});

test('full search: 3,149,280 positions, none more than 11 moves away', () => {
  const seen = new Set([SOLVED]);
  let frontier = [SOLVED];
  const counts = [1];
  while (frontier.length) {
    const next = [];
    for (const s of frontier) for (let m = 0; m < 8; m++) {
      const t = applyMove(s, m);
      if (!seen.has(t)) { seen.add(t); next.push(t); }
    }
    if (next.length) counts.push(next.length);
    frontier = next;
  }
  assert.equal(seen.size, 3149280);
  assert.deepEqual(counts, [1, 8, 48, 288, 1728, 10248, 59304, 315198, 1225483, 1455856, 81028, 90]);
});

test('solutions solve the puzzle and are never longer than the scramble', () => {
  let seed = 12345;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let i = 0; i < 300; i++) {
    const len = 1 + (i % 15);
    const scr = randomScramble(len, rng);
    const state = applyAlg(SOLVED, scr);
    const res = solve(state);
    assert.ok(res.moves, `${scr}: ${res.error}`);
    assert.equal(applyAlg(state, res.moves.join(' ')), SOLVED, scr);
    assert.ok(res.moves.length <= Math.min(len, 11), `${scr} -> ${res.moves.join(' ')}`);
  }
});

test('works however the puzzle is held', () => {
  const scrambled = applyAlg(SOLVED, "R U L' B R' L U'");
  const rotations = [
    [[0, 1, 0], 90], [[0, 1, 0], 180], [[1, 0, 0], 90], [[1, 0, 0], -90],
    [[0, 0, 1], 90], [[1, 1, 1], 120], [[1, -1, 1], 240], [[1, 1, 0], 180],
  ];
  for (const [axis, deg] of rotations) {
    const held = rotatePuzzle(scrambled, axis, deg);
    const res = solve(held);
    assert.ok(res.moves, res.error);
    const done = applyAlg(held, res.moves.join(' '));
    for (let f = 0; f < 6; f++) assert.equal(new Set(done.slice(f * 5, f * 5 + 5)).size, 1, `face ${f} after ${axis} ${deg}`);
    assert.ok(res.moves.length <= 7);
  }
  // A solved puzzle held any way needs no moves.
  assert.deepEqual(solve(rotatePuzzle(SOLVED, [1, 0, 0], 90)).moves, []);
});

test('rejects impossible input', () => {
  assert.match(validate('W'.repeat(30))[0], /white/);
  // swap two stickers on one corner
  const s = [...SOLVED];
  const c = SLOTS.map((sl, i) => [sl, i]).filter(([sl]) => sl.pos.join() === '-1,-1,-1').map(([, i]) => i);
  [s[c[0]], s[c[1]]] = [s[c[1]], s[c[0]]];
  assert.ok(validate(s.join('')).length > 0);
  // twist one free corner in place: valid stickers but unreachable
  const t = [...SOLVED];
  [t[c[0]], t[c[1]], t[c[2]]] = [t[c[1]], t[c[2]], t[c[0]]];
  assert.equal(validate(t.join('')).length, 0);
  assert.ok(solve(t.join('')).error);
});

test('diagnose finds a twisted corner, swapped centres and swapped corners', async () => {
  const { diagnose } = await import('../src/skewb.js');
  const base = applyAlg(SOLVED, "R U' L B");
  const corner = (p) => SLOTS.map((sl, i) => [sl, i]).filter(([sl]) => sl.pos.join() === p).map(([, i]) => i);

  // twist the bottom-left-back corner
  const c = corner('-1,-1,-1');
  const t = [...base];
  [t[c[0]], t[c[1]], t[c[2]]] = [base[c[1]], base[c[2]], base[c[0]]];
  const d1 = diagnose(t.join(''));
  assert.ok(d1.fixes.length > 0 && d1.fixes.every((f) => f.kind === 'twist'));
  assert.ok(d1.fixes.some((f) => f.corner === 'bottom-left-back'));

  // swap the U and F centres
  const s = [...base];
  [s[0], s[10]] = [base[10], base[0]];
  const d2 = diagnose(s.join(''));
  assert.ok(d2.fixes.some((f) => f.kind === 'centres' && /top and front/.test(f.text)));

  // a solvable state needs no fix
  assert.equal(diagnose(base).solvable, true);
});
