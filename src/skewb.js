// Skewb model and optimal solver.
//
// Coordinates: +x = Right, +y = Up, +z = Front. Corners sit at (±1, ±1, ±1).
// A state is a 30-character string of colour letters (W Y G B R O), five per
// face in the face order U R F D L B. Within a face the order is:
//   0 = centre, 1 = top-left corner, 2 = top-right, 3 = bottom-right, 4 = bottom-left
// as seen when looking straight at that face in a standard cube net
// (U is viewed with Back at the top, D with Front at the top, the four side
// faces with U at the top).
//
// Moves use WCA Skewb notation. Each move turns the half of the puzzle that
// contains the named corner, 120 degrees clockwise as seen looking at that corner:
//   R = down-right-back corner   U = up-left-back corner
//   L = down-left-front corner   B = down-left-back corner
// None of these moves touch the up-front-right corner, so that corner is the
// fixed reference piece for solving.

export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];

// normal, right and up vectors for viewing each face in a net
const FACE_GEOM = {
  U: { n: [0, 1, 0], r: [1, 0, 0], u: [0, 0, -1] },
  R: { n: [1, 0, 0], r: [0, 0, -1], u: [0, 1, 0] },
  F: { n: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0] },
  D: { n: [0, -1, 0], r: [1, 0, 0], u: [0, 0, 1] },
  L: { n: [-1, 0, 0], r: [0, 0, 1], u: [0, 1, 0] },
  B: { n: [0, 0, -1], r: [-1, 0, 0], u: [0, 1, 0] },
};

// Solved colours: white top, green front (WCA scrambling orientation).
export const SOLVED_SCHEME = { U: 'W', R: 'R', F: 'G', D: 'Y', L: 'O', B: 'B' };
export const OPPOSITE = { W: 'Y', Y: 'W', G: 'B', B: 'G', R: 'O', O: 'R' };
export const SOLVED = FACES.map((f) => SOLVED_SCHEME[f].repeat(5)).join('');

const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const key = (pos, normal) => pos.join(',') + '|' + normal.join(',');

// Build sticker slots: each has a position (centre = face normal, corner = corner
// vector) and the normal of the face it lies on.
const SLOTS = [];
for (const f of FACES) {
  const { n, r, u } = FACE_GEOM[f];
  SLOTS.push({ face: f, pos: n, normal: n });
  const tl = add(sub(n, r), u);
  const tr = add(add(n, r), u);
  const br = sub(add(n, r), u);
  const bl = sub(sub(n, r), u);
  for (const p of [tl, tr, br, bl]) SLOTS.push({ face: f, pos: p, normal: n });
}
const SLOT_INDEX = new Map(SLOTS.map((s, i) => [key(s.pos, s.normal), i]));

// Rotate integer vector v about axis c (a corner vector) by `turns` x 120 degrees,
// clockwise when looking at the corner from outside.
function rotate(v, c, turns) {
  // A clockwise 120-degree turn about (sx, sy, sz) is a signed cyclic coordinate
  // permutation. Work in a frame where the axis is (1,1,1): flip signs, then
  // cycle x->z->y (clockwise seen from the tip of (1,1,1)), then flip back.
  // The sign flip is a reflection when it flips an odd number of axes, which
  // reverses the turn direction, so compensate for that.
  if (c[0] * c[1] * c[2] < 0) turns = (3 - turns) % 3;
  let w = v.map((x, i) => x * c[i]);
  for (let t = 0; t < turns; t++) w = [w[1], w[2], w[0]];
  return w.map((x, i) => x * c[i]);
}

const AXES = {
  R: [1, -1, -1],
  U: [-1, 1, -1],
  L: [-1, -1, 1],
  B: [-1, -1, -1],
};

function buildMove(c, turns) {
  const perm = SLOTS.map((_, i) => i); // perm[newSlot] = oldSlot
  SLOTS.forEach((s, i) => {
    if (dot(s.pos, c) <= 0) return; // not in the turning half
    const j = SLOT_INDEX.get(key(rotate(s.pos, c, turns), rotate(s.normal, c, turns)));
    perm[j] = i;
  });
  return perm;
}

export const MOVE_NAMES = [];
export const MOVES = [];
for (const [name, c] of Object.entries(AXES)) {
  MOVE_NAMES.push(name, name + "'");
  MOVES.push(buildMove(c, 1), buildMove(c, 2));
}
const INVERSE = MOVES.map((_, i) => i ^ 1);

export function applyMove(state, m) {
  const p = MOVES[m];
  let out = '';
  for (let i = 0; i < 30; i++) out += state[p[i]];
  return out;
}

export function applyAlg(state, alg) {
  for (const tok of alg.trim().split(/\s+/).filter(Boolean)) {
    const m = MOVE_NAMES.indexOf(tok);
    if (m < 0) throw new Error('Unknown move: ' + tok);
    state = applyMove(state, m);
  }
  return state;
}

// ---- Orientation handling -------------------------------------------------
// The up-front-right corner never moves, so its three colours decide which
// colour each face must end up. We relabel the colours so that target becomes
// the standard scheme, letting one precomputed table serve every orientation.

const UFR = [1, 1, 1];
const UFR_SLOTS = ['U', 'F', 'R'].map((f) => SLOT_INDEX.get(key(UFR, FACE_GEOM[f].n)));

// Each corner's three slots, listed clockwise as seen looking at the corner.
const CORNERS = [];
for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) CORNERS.push([x, y, z]);
const CORNER_SLOTS = CORNERS.map((c) => {
  const n0 = FACES.map((f) => FACE_GEOM[f].n).find((n) => dot(n, c) === 1);
  const n1 = rotate(n0, c, 1);
  const n2 = rotate(n1, c, 1);
  return [n0, n1, n2].map((n) => SLOT_INDEX.get(key(c, n)));
});
const CENTRE_SLOTS = FACES.map((_, i) => i * 5);

// Colour triples (in clockwise order) that a real corner piece can show. A
// mirror-image triple means two stickers are swapped, which cannot happen.
const VALID_CORNERS = new Set();
for (const slots of CORNER_SLOTS) {
  const cols = slots.map((i) => SOLVED[i]);
  for (let r = 0; r < 3; r++) VALID_CORNERS.add(cols.slice(r).concat(cols.slice(0, r)).join(''));
}

export function validate(state) {
  const errors = [];
  if (typeof state !== 'string' || state.length !== 30) return ['State must be 30 stickers.'];
  for (const c of 'WYGBRO') {
    const n = state.split(c).length - 1;
    if (n !== 5) errors.push(`There are ${n} ${colourName(c)} stickers; there should be 5.`);
  }
  if (errors.length) return errors;
  const centres = CENTRE_SLOTS.map((i) => state[i]);
  if (new Set(centres).size !== 6) errors.push('Every face centre must be a different colour.');
  CORNER_SLOTS.forEach((slots) => {
    const cols = slots.map((i) => state[i]).join('');
    if (!VALID_CORNERS.has(cols)) errors.push(`A corner has colours ${[...cols].map(colourName).join(', ')}, which no real corner has.`);
  });
  return errors;
}

export function colourName(c) {
  return { W: 'white', Y: 'yellow', G: 'green', B: 'blue', R: 'red', O: 'orange' }[c] || c;
}

function normalise(state) {
  // target colours for U, F, R from the fixed corner; D, B, L are their opposites
  const [u, f, r] = UFR_SLOTS.map((i) => state[i]);
  const target = { U: u, F: f, R: r, D: OPPOSITE[u], B: OPPOSITE[f], L: OPPOSITE[r] };
  const relabel = {};
  for (const face of FACES) relabel[target[face]] = SOLVED_SCHEME[face];
  return [...state].map((c) => relabel[c]).join('');
}

// ---- Solver ---------------------------------------------------------------
// Meet in the middle: a table of every position within 6 moves of solved
// (about 72,000), then a search of up to 5 moves out from the scramble.
// Every Skewb position is at most 11 moves from solved, so this always finds
// a shortest solution.

const FORWARD_DEPTH = 6;
const BACKWARD_DEPTH = 5;
let forward = null; // state -> depth * 8 + last move applied from solved

function buildForward() {
  forward = new Map([[SOLVED, -1]]);
  let frontier = [SOLVED];
  for (let d = 1; d <= FORWARD_DEPTH; d++) {
    const next = [];
    for (const s of frontier) {
      for (let m = 0; m < 8; m++) {
        const t = applyMove(s, m);
        if (!forward.has(t)) {
          forward.set(t, d * 8 + m);
          next.push(t);
        }
      }
    }
    frontier = next;
  }
}

function pathToSolved(state) {
  const path = [];
  let v = forward.get(state);
  while (v !== -1) {
    const m = v & 7;
    path.push(INVERSE[m]);
    state = applyMove(state, INVERSE[m]);
    v = forward.get(state);
  }
  return path;
}

export function init() {
  if (!forward) buildForward();
}

// Returns { moves: ["R", "U'", ...] } or { error: "..." }.
export function solve(state) {
  const errors = validate(state);
  if (errors.length) return { error: errors.join(' ') };
  init();
  const start = normalise(state);

  let best = null;
  let bestLen = Infinity;
  const parent = new Map([[start, null]]); // state -> [prevState, move]
  let frontier = [start];
  for (let k = 0; k <= BACKWARD_DEPTH && k < bestLen; k++) {
    for (const s of frontier) {
      const v = forward.get(s);
      if (v === undefined) continue;
      const len = k + (v === -1 ? 0 : v >> 3);
      if (len < bestLen) { bestLen = len; best = s; }
    }
    if (k === BACKWARD_DEPTH) break;
    const next = [];
    for (const s of frontier) {
      for (let m = 0; m < 8; m++) {
        const t = applyMove(s, m);
        if (!parent.has(t)) { parent.set(t, [s, m]); next.push(t); }
      }
    }
    frontier = next;
  }
  if (!best) return { error: 'This position cannot be reached by turning a Skewb. Check for a twisted corner or two swapped stickers.' };

  const firstHalf = [];
  for (let s = best; parent.get(s); s = parent.get(s)[0]) firstHalf.unshift(parent.get(s)[1]);
  const moves = firstHalf.concat(pathToSolved(best)).map((m) => MOVE_NAMES[m]);
  return { moves };
}

export function randomScramble(n = 11, rng = Math.random) {
  const out = [];
  let lastAxis = -1;
  while (out.length < n) {
    const m = Math.floor(rng() * 8);
    if (m >> 1 === lastAxis) continue;
    lastAxis = m >> 1;
    out.push(MOVE_NAMES[m]);
  }
  return out.join(' ');
}

export { SLOTS, FACE_GEOM, AXES };

// ---- Diagnosis ------------------------------------------------------------
// When a position passes the sticker checks but cannot be solved, the puzzle
// (or the entry) has one piece in a state that turning can never produce. Try
// each single physical repair and report the ones that make it solvable.

const CORNER_WORDS = (c) => [c[1] > 0 ? 'top' : 'bottom', c[0] > 0 ? 'right' : 'left', c[2] > 0 ? 'front' : 'back'].join('-');
const FACE_WORDS = { U: 'top', D: 'bottom', F: 'front', B: 'back', R: 'right', L: 'left' };

function solvable(state) {
  return !!solve(state).moves;
}

function swapAt(state, pairs) {
  const a = [...state];
  for (const [i, j] of pairs) [a[i], a[j]] = [state[j], state[i]];
  return a.join('');
}

// Returns { fixes: [{ kind, text, slots }] }. An empty list means more than one
// thing is wrong.
export function diagnose(state) {
  if (validate(state).length) return { fixes: [] };
  if (solvable(state)) return { fixes: [], solvable: true };
  const fixes = [];

  // 1. One corner twisted in place.
  CORNERS.forEach((c, ci) => {
    const s = CORNER_SLOTS[ci];
    for (const dir of [1, 2]) {
      const a = [...state];
      for (let k = 0; k < 3; k++) a[s[(k + dir) % 3]] = state[s[k]];
      if (solvable(a.join(''))) {
        fixes.push({
          kind: 'twist',
          corner: CORNER_WORDS(c),
          text: `the ${CORNER_WORDS(c)} corner is twisted. Turn that corner piece a third of a turn ${dir === 1 ? 'clockwise' : 'anticlockwise'} (looking at the corner).`,
          slots: s,
        });
      }
    }
  });

  // 2. Two centres swapped.
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
    const a = CENTRE_SLOTS[i];
    const b = CENTRE_SLOTS[j];
    if (solvable(swapAt(state, [[a, b]]))) {
      fixes.push({
        kind: 'centres',
        text: `the ${FACE_WORDS[FACES[i]]} and ${FACE_WORDS[FACES[j]]} centres are swapped. Swap those two centre pieces.`,
        slots: [a, b],
      });
    }
  }

  // 3. Two corners swapped (only checked if nothing simpler explains it).
  if (!fixes.length) {
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
      const si = CORNER_SLOTS[i];
      const sj = CORNER_SLOTS[j];
      for (let r = 0; r < 3; r++) {
        const a = [...state];
        for (let k = 0; k < 3; k++) {
          a[si[k]] = state[sj[(k + r) % 3]];
          a[sj[(k + r) % 3]] = state[si[k]];
        }
        if (!validate(a.join('')).length && solvable(a.join(''))) {
          fixes.push({
            kind: 'corners',
            text: `the ${CORNER_WORDS(CORNERS[i])} and ${CORNER_WORDS(CORNERS[j])} corners are swapped. Swap those two corner pieces.`,
            slots: [...si, ...sj],
          });
          break;
        }
      }
    }
  }
  return { fixes };
}
