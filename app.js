import {
  FACES, SOLVED, applyMove, MOVE_NAMES, solve, init, validate, randomScramble, applyAlg,
} from './src/skewb.js';

const COLOURS = [
  { c: 'W', name: 'White', hex: '#f4f4f4' },
  { c: 'Y', name: 'Yellow', hex: '#ffd500' },
  { c: 'G', name: 'Green', hex: '#009b48' },
  { c: 'B', name: 'Blue', hex: '#0046ad' },
  { c: 'R', name: 'Red', hex: '#c41e3a' },
  { c: 'O', name: 'Orange', hex: '#ff5800' },
];
const HEX = Object.fromEntries(COLOURS.map((x) => [x.c, x.hex]));
const EMPTY = '.';
const BLANK_HEX = '#3a3d45';

// Net layout (in face units):     U
//                               L F R B
//                                 D
const NET_POS = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
const SIZE = 100;
const GAP = 4;

// Sticker shapes inside a unit face, y downwards: centre diamond then TL, TR, BR, BL triangles.
const SHAPES = [
  [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  [[0, 0], [0.5, 0], [0, 0.5]],
  [[0.5, 0], [1, 0], [1, 0.5]],
  [[1, 0.5], [1, 1], [0.5, 1]],
  [[0, 0.5], [0, 1], [0.5, 1]],
];

const $ = (id) => document.getElementById(id);
const net = $('net');
const SVGNS = 'http://www.w3.org/2000/svg';

let stickers = loadStickers();
let selected = 'W';
let solution = null; // { start, moves }
let step = 0;

function loadStickers() {
  const s = localStorage.getItem('skewb.stickers');
  return s && s.length === 30 ? s : EMPTY.repeat(30);
}
function saveStickers() {
  localStorage.setItem('skewb.stickers', stickers);
}

// ---- Drawing ----------------------------------------------------------------

const polys = [];
function buildNet() {
  FACES.forEach((f, fi) => {
    const [gx, gy] = NET_POS[f];
    const ox = gx * SIZE + GAP / 2;
    const oy = gy * SIZE + GAP / 2;
    const s = SIZE - GAP;
    const g = document.createElementNS(SVGNS, 'g');
    SHAPES.forEach((shape, k) => {
      const p = document.createElementNS(SVGNS, 'polygon');
      p.setAttribute('points', shape.map(([x, y]) => `${ox + x * s},${oy + y * s}`).join(' '));
      p.setAttribute('class', 'sticker');
      p.dataset.index = fi * 5 + k;
      p.addEventListener('click', () => paint(fi * 5 + k));
      g.appendChild(p);
      polys[fi * 5 + k] = p;
    });
    const label = document.createElementNS(SVGNS, 'text');
    label.setAttribute('x', ox + s / 2);
    label.setAttribute('y', oy + s / 2 + 5);
    label.setAttribute('class', 'facelabel');
    label.textContent = f;
    g.appendChild(label);
    net.appendChild(g);
  });
}

function draw(state = currentDisplay()) {
  for (let i = 0; i < 30; i++) {
    const c = state[i];
    polys[i].setAttribute('fill', c === EMPTY ? BLANK_HEX : HEX[c]);
  }
  // highlight the half that the next move turns
  polys.forEach((p) => p.classList.remove('moving'));
  if (solution && step < solution.moves.length) {
    const before = currentDisplay();
    const after = applyMove(before, MOVE_NAMES.indexOf(solution.moves[step]));
    // stickers that change colour belong to the turning half (approximation that is fine for display)
    for (let i = 0; i < 30; i++) if (before[i] !== after[i]) polys[i].classList.add('moving');
  }
  drawPalette();
}

function drawPalette() {
  const pal = $('palette');
  pal.innerHTML = '';
  for (const { c, name, hex } of COLOURS) {
    const n = [...stickers].filter((x) => x === c).length;
    const b = document.createElement('button');
    b.className = 'swatch' + (c === selected ? ' selected' : '') + (n > 5 ? ' over' : n === 5 ? ' full' : '');
    b.style.setProperty('--sw', hex);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', c === selected);
    b.setAttribute('aria-label', `${name}, ${n} of 5 placed`);
    b.innerHTML = `<span class="chip"></span><span class="count">${n}/5</span>`;
    b.addEventListener('click', () => { selected = c; drawPalette(); });
    pal.appendChild(b);
  }
}

function currentDisplay() {
  if (!solution) return stickers;
  let s = solution.start;
  for (let i = 0; i < step; i++) s = applyMove(s, MOVE_NAMES.indexOf(solution.moves[i]));
  return s;
}

// ---- Editing ----------------------------------------------------------------

function paint(i) {
  if (solution) exitSolution();
  const arr = [...stickers];
  arr[i] = arr[i] === selected ? EMPTY : selected;
  stickers = arr.join('');
  saveStickers();
  draw();
}

function exitSolution() {
  solution = null;
  step = 0;
  $('result').hidden = true;
  $('hint').textContent = 'Pick a colour, then tap stickers to copy your Skewb.';
}

// ---- Solving ----------------------------------------------------------------

function doSolve() {
  const missing = [...stickers].filter((x) => x === EMPTY).length;
  if (missing) return showMessage(`${missing} sticker${missing > 1 ? 's are' : ' is'} still blank.`, true);
  const errs = validate(stickers);
  if (errs.length) return showMessage(errs.join('<br>'), true);
  const res = solve(stickers);
  if (res.error) return showMessage(res.error, true);
  solution = { start: stickers, moves: res.moves };
  step = 0;
  renderSolution();
}

function showMessage(html, isError) {
  solution = null;
  $('result').hidden = false;
  $('message').innerHTML = html;
  $('message').className = isError ? 'error' : '';
  $('moves').innerHTML = '';
  $('stepper').hidden = true;
  $('stepper2').hidden = true;
  draw();
}

function renderSolution() {
  const { moves } = solution;
  $('result').hidden = false;
  $('message').className = '';
  $('message').innerHTML = moves.length === 0
    ? 'Already solved!'
    : `Solved in <b>${moves.length}</b> move${moves.length > 1 ? 's' : ''}. That's the fewest possible.`;
  const box = $('moves');
  box.innerHTML = '';
  moves.forEach((m, i) => {
    const chip = document.createElement('button');
    chip.className = 'move' + (i < step ? ' done' : i === step ? ' current' : '');
    chip.textContent = m;
    chip.addEventListener('click', () => { step = i; renderSolution(); });
    box.appendChild(chip);
  });
  $('stepper').hidden = moves.length === 0;
  $('stepper2').hidden = false;
  $('stepLabel').textContent = step < moves.length ? `Move ${step + 1} of ${moves.length}` : 'Done!';
  $('prevBtn').disabled = step === 0;
  $('nextBtn').disabled = step >= moves.length;
  $('hint').textContent = step < moves.length
    ? `Next: ${describe(moves[step])}. Highlighted stickers are the ones that move.`
    : 'Solved. Tap a sticker to enter a new puzzle.';
  draw();
}

function describe(m) {
  const corner = { R: 'bottom-right-back', L: 'bottom-left-front', U: 'top-left-back', B: 'bottom-left-back' }[m[0]];
  return `${m} turns the ${corner} corner ${m.endsWith("'") ? 'anticlockwise' : 'clockwise'}`;
}

// ---- Help diagram -----------------------------------------------------------

function drawCornerDiagram() {
  const svg = $('cornerDiagram');
  // Oblique view: front face square-on, depth going up and to the right.
  const P = ([x, y, z]) => [104 + 70 * (0.8 * x - 0.4 * z), 100 + 70 * (-0.8 * y + 0.3 * z)];
  const corners = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x, y, z]);
  const hidden = (c) => c[0] === -1 && c[1] === -1 && c[2] === -1;
  let html = '';
  // edges
  for (const a of corners) for (const b of corners) {
    const diff = a.filter((v, i) => v !== b[i]).length;
    if (diff !== 1 || a.join() > b.join()) continue;
    const [x1, y1] = P(a);
    const [x2, y2] = P(b);
    const dashed = hidden(a) || hidden(b);
    html += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${dashed ? 'hidden' : 'edge'}"/>`;
  }
  // visible faces labels
  const faceLabel = (t, p) => { const [x, y] = P(p); html += `<text x="${x}" y="${y + 5}" class="flabel">${t}</text>`; };
  faceLabel('U', [0, 1, 0]); faceLabel('F', [0.1, -0.45, 1]); faceLabel('R', [1, 0, 0]);
  const marks = { R: [1, -1, -1], L: [-1, -1, 1], U: [-1, 1, -1], B: [-1, -1, -1] };
  for (const [name, c] of Object.entries(marks)) {
    const [x, y] = P(c);
    const dx = c[0] * 16;
    const dy = c[1] * -16 + (c[2] < 0 && c[0] < 0 && c[1] < 0 ? -4 : 0);
    html += `<circle cx="${x}" cy="${y}" r="7" class="dot"/><text x="${x + dx}" y="${y + dy + 5}" class="mlabel">${name}</text>`;
  }
  const [fx, fy] = P([1, 1, 1]);
  html += `<circle cx="${fx}" cy="${fy}" r="6" class="fixed"/><text x="${fx - 10}" y="${fy + 18}" class="note">fixed</text>`;
  svg.innerHTML = html;
}

// ---- Wiring -----------------------------------------------------------------

$('solveBtn').addEventListener('click', doSolve);
$('clearBtn').addEventListener('click', () => { exitSolution(); stickers = EMPTY.repeat(30); saveStickers(); draw(); });
$('solvedBtn').addEventListener('click', () => { exitSolution(); stickers = SOLVED; saveStickers(); draw(); });
$('scrambleBtn').addEventListener('click', () => {
  exitSolution();
  stickers = applyAlg(SOLVED, randomScramble(11));
  saveStickers();
  draw();
});
$('prevBtn').addEventListener('click', () => { if (step > 0) { step--; renderSolution(); } });
$('nextBtn').addEventListener('click', () => { if (step < solution.moves.length) { step++; renderSolution(); } });
$('editBtn').addEventListener('click', () => { exitSolution(); draw(); });
$('helpBtn').addEventListener('click', () => $('help').showModal());

buildNet();
drawCornerDiagram();
draw();
if (!localStorage.getItem('skewb.seenHelp')) {
  localStorage.setItem('skewb.seenHelp', '1');
  $('help').showModal();
}
// Build the lookup table while the user is entering colours.
setTimeout(init, 50);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
