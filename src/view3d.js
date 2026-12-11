// A small 3D Skewb drawn in SVG, with no libraries. It can animate one move:
// the half of the puzzle holding the move's corner turns 120 degrees.

import { SLOTS, AXES } from './skewb.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const HEX = { W: '#f4f4f4', Y: '#ffd500', G: '#009b48', B: '#0046ad', R: '#c41e3a', O: '#ff5800', '.': '#3a3d45' };

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, k) => a.map((v) => v * k);
const add = (a, b) => a.map((v, i) => v + b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Rodrigues rotation of v about unit axis k by angle t (radians, right-hand rule).
function rot(v, k, t) {
  const c = Math.cos(t);
  const s = Math.sin(t);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

// 3D outline of each sticker.
const POLYS = SLOTS.map((s) => {
  const n = s.normal;
  const inPlane = [0, 1, 2].filter((i) => n[i] === 0);
  const unit = (i, sign) => { const e = [0, 0, 0]; e[i] = sign; return e; };
  if (s.pos === n || s.pos.join() === n.join()) {
    const [a, b] = inPlane;
    return [add(n, unit(a, 1)), add(n, unit(b, 1)), add(n, unit(a, -1)), add(n, unit(b, -1))];
  }
  const p = s.pos;
  const m1 = [...p]; m1[inPlane[0]] = 0;
  const m2 = [...p]; m2[inPlane[1]] = 0;
  return [p, m1, m2];
});

// Hexagon where the cut plane through the puzzle's middle meets the cube.
function cutHexagon(c) {
  const pts = [];
  for (let i = 0; i < 3; i++) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const v = [0, 0, 0];
    v[(i + 1) % 3] = a;
    v[(i + 2) % 3] = b;
    if (dot(v, c) === 0) pts.push(v);
  }
  const k = scale(c, 1 / Math.sqrt(3));
  const e1 = pts[0];
  const e2 = cross(k, e1);
  pts.sort((p, q) => Math.atan2(dot(p, e2), dot(p, e1)) - Math.atan2(dot(q, e2), dot(q, e1)));
  return pts.map((p) => scale(p, 0.995));
}

export class SkewbView {
  constructor(svg) {
    this.svg = svg;
    this.yaw = -35;
    this.pitch = 28;
    this.state = null;
    this.anim = null; // { move, t }
    this.marker = null; // move letter whose corner to mark
    svg.setAttribute('viewBox', '-2.5 -2.5 5 5');
    this.enableDrag();
  }

  setState(state, nextMove = null) {
    this.state = state;
    this.marker = nextMove;
    this.anim = null;
    this.render();
  }

  // Animate `move` (e.g. "R'") from the current state. Resolves when done.
  play(move, ms = 700) {
    return new Promise((resolve) => {
      const start = performance.now();
      const frame = (now) => {
        const t = Math.min(1, (now - start) / ms);
        this.anim = { move, t: t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2 };
        this.render();
        if (t < 1) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });
  }

  project(p) {
    const y = (this.yaw * Math.PI) / 180;
    const x = (this.pitch * Math.PI) / 180;
    const a = [p[0] * Math.cos(y) + p[2] * Math.sin(y), p[1], -p[0] * Math.sin(y) + p[2] * Math.cos(y)];
    return [a[0], a[1] * Math.cos(x) - a[2] * Math.sin(x), a[1] * Math.sin(x) + a[2] * Math.cos(x)];
  }

  render() {
    if (!this.state) return;
    const items = [];
    let axis = null;
    let angle = 0;
    if (this.anim) {
      const m = this.anim.move;
      axis = AXES[m[0]];
      angle = (m.endsWith("'") ? 1 : -1) * (2 * Math.PI / 3) * this.anim.t;
    }
    const k = axis && scale(axis, 1 / Math.sqrt(3));
    const moving = (p) => axis && dot(p, axis) > 0;
    const place = (p, turn) => (turn ? rot(p, k, angle) : p);

    SLOTS.forEach((s, i) => {
      const turn = moving(s.pos);
      const n = this.project(place(s.normal, turn));
      if (n[2] <= 0.01) return; // facing away
      const pts = POLYS[i].map((p) => this.project(place(p, turn)));
      const z = pts.reduce((acc, p) => acc + p[2], 0) / pts.length;
      items.push({ pts, z, fill: HEX[this.state[i]], cls: 'st3' });
    });
    if (axis) {
      const hex = cutHexagon(axis);
      for (const turn of [false, true]) {
        const pts = hex.map((p) => this.project(place(p, turn)));
        items.push({ pts, z: -0.5, fill: '#0c0d10', cls: 'core3' });
      }
    }
    items.sort((a, b) => a.z - b.z);
    let html = items.map(({ pts, fill, cls }) => `<polygon class="${cls}" fill="${fill}" points="${pts.map((p) => `${p[0].toFixed(3)},${(-p[1]).toFixed(3)}`).join(' ')}"/>`).join('');

    // Mark the corner the next move turns around, with a curved arrow showing
    // the clockwise (or anticlockwise) direction as seen from that corner.
    const markMove = this.anim ? this.anim.move : this.marker;
    if (markMove) {
      const c = AXES[markMove[0]];
      const p = this.project(c);
      const hidden = p[2] < 0;
      const lp = this.project(scale(c, 1.55));
      html += this.arrow(c, markMove.endsWith("'"));
      html += `<circle cx="${p[0]}" cy="${-p[1]}" r="0.12" class="axis3${hidden ? ' behind' : ''}"/>`;
      html += `<text x="${lp[0]}" y="${-lp[1] + 0.12}" class="axislabel3">${markMove}</text>`;
    }
    this.svg.innerHTML = html;
  }

  // A ring of arrows around the axis corner, drawn in the plane of the cut.
  arrow(c, prime) {
    const k = scale(c, 1 / Math.sqrt(3));
    const base = scale(c, 1.12);
    const e1 = scale(sub([c[0], 0, 0], scale(k, dot([c[0], 0, 0], k))), 1);
    const len = Math.hypot(...e1);
    const u = scale(e1, 1 / len);
    const v = cross(k, u);
    const r = 0.62;
    const dir = prime ? 1 : -1; // clockwise looking at the corner = negative angle
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const t = dir * (i / 20) * (Math.PI * 1.3);
      pts.push(this.project(add(base, add(scale(u, r * Math.cos(t)), scale(v, r * Math.sin(t))))));
    }
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(3)},${(-p[1]).toFixed(3)}`).join(' ');
    const a = pts[pts.length - 1];
    const b = pts[pts.length - 3];
    const ang = Math.atan2(-(a[1] - b[1]), a[0] - b[0]);
    const h = 0.18;
    const head = [
      [a[0], -a[1]],
      [a[0] - h * Math.cos(ang - 0.45), -a[1] - h * Math.sin(ang - 0.45)],
      [a[0] - h * Math.cos(ang + 0.45), -a[1] - h * Math.sin(ang + 0.45)],
    ];
    return `<path d="${d}" class="arrow3"/><polygon class="arrowhead3" points="${head.map((p) => p.map((x) => x.toFixed(3)).join(',')).join(' ')}"/>`;
  }

  enableDrag() {
    let last = null;
    this.svg.addEventListener('pointerdown', (e) => { last = [e.clientX, e.clientY]; this.dragged = false; this.svg.setPointerCapture(e.pointerId); });
    this.svg.addEventListener('pointermove', (e) => {
      if (!last) return;
      const dx = e.clientX - last[0];
      const dy = e.clientY - last[1];
      if (Math.abs(dx) + Math.abs(dy) > 2) this.dragged = true;
      this.yaw += dx * 0.5;
      this.pitch = Math.max(-89, Math.min(89, this.pitch + dy * 0.5));
      last = [e.clientX, e.clientY];
      this.render();
    });
    const end = () => { last = null; };
    this.svg.addEventListener('pointerup', end);
    this.svg.addEventListener('pointercancel', end);
  }

  resetView() {
    this.yaw = -35;
    this.pitch = 28;
    this.render();
  }
}
