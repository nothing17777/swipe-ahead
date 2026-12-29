// Moving pictures drawn in code, so the feed needs no real videos.
const mix = (a, b, t) => a + (b - a) * t;
const PALETTES = [
  ['#10243f', '#e9785a', '#f7c98b'], ['#0f2f3a', '#3f9c93', '#dbe9c8'], ['#2a1838', '#b4497a', '#f3b58f'],
  ['#14281d', '#6c9a4b', '#f0dc9a'], ['#141b33', '#4d6fc4', '#c9d8f5'], ['#2b1a14', '#c4622d', '#f5d3a1'],
];
const noise = (n, seed) => { const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return x - Math.floor(x); };

function sky(g, w, h, [dark, mid, light]) {
  const fill = g.createLinearGradient(0, 0, 0, h);
  fill.addColorStop(0, dark); fill.addColorStop(0.55, mid); fill.addColorStop(1, light);
  g.fillStyle = fill; g.fillRect(0, 0, w, h);
}

function hills(g, w, h, t, seed, colors) {
  sky(g, w, h, colors);
  g.fillStyle = colors[2];
  g.beginPath(); g.arc(w * mix(0.25, 0.75, noise(1, seed)), h * (0.44 - 0.006 * t), w * 0.11, 0, 7); g.fill();
  for (let layer = 0; layer < 5; layer++) {
    g.globalAlpha = 0.35 + layer * 0.16;
    g.fillStyle = colors[0];
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 60) {
      const p = x / w * 3 + t * 0.05 * (layer + 1) + layer * 9 + seed;
      g.lineTo(x, h * (0.5 + layer * 0.1) - h * 0.07 * (Math.sin(p) + 0.5 * Math.sin(p * 2.3) + 0.2 * Math.sin(p * 5.1)));
    }
    g.lineTo(w, h); g.fill();
  }
  g.globalAlpha = 1;
}

function city(g, w, h, t, seed, colors) {
  sky(g, w, h, colors);
  for (let layer = 0; layer < 3; layer++) {
    const wide = w / (7 - layer * 1.5);
    const shift = t * w * 0.02 * (layer + 1);
    const first = Math.floor(shift / wide);
    for (let i = first; i < first + 10; i++) {
      const tall = h * (0.24 + 0.3 * noise(i, seed + layer)) * (1 - layer * 0.16);
      const x = i * wide - shift;
      g.globalAlpha = 0.45 + layer * 0.27; g.fillStyle = colors[0];
      g.fillRect(x, h - tall, wide * 0.92, tall);
      if (layer < 1) continue;
      g.fillStyle = colors[2];
      const cell = wide / 5;
      for (let r = 1; r * cell * 1.5 < tall; r++) for (let c = 0; c < 3; c++) {
        if (noise(i * 57 + r * 7 + c, seed) > 0.55) g.fillRect(x + cell * (0.7 + c * 1.3), h - tall + r * cell * 1.5, cell * 0.6, cell * 0.8);
      }
    }
  }
  g.globalAlpha = 1;
}

function sea(g, w, h, t, seed, colors) {
  sky(g, w, h, colors);
  for (let i = 0; i < 9; i++) {
    const y = h * (0.46 + i * 0.065);
    g.globalAlpha = 0.24 + i * 0.05; g.fillStyle = i % 2 ? colors[1] : colors[0];
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 50) g.lineTo(x, y + h * 0.012 * (1 + i * 0.3) * Math.sin(x / w * (9 - i * 0.6) + t * (0.8 + i * 0.12) + i * 2 + seed));
    g.lineTo(w, h); g.fill();
  }
  g.globalAlpha = 1;
}

function road(g, w, h, t, seed, colors) {
  sky(g, w, h, colors);
  const top = h * 0.48;
  g.fillStyle = colors[0]; g.fillRect(0, top, w, h - top);
  const bend = Math.sin(t * 0.3 + seed) * w * 0.12;
  g.fillStyle = '#22262d';
  g.beginPath(); g.moveTo(w * 0.48 + bend, top); g.lineTo(w * 0.52 + bend, top); g.lineTo(w * 1.1, h); g.lineTo(-w * 0.1, h); g.fill();
  g.fillStyle = colors[2];
  for (let i = 0; i < 9; i++) {
    const z = ((i - t * 1.6) % 9 + 9) % 9 / 9;
    const near = (1 - z) ** 3;
    const y = top + (h - top) * near;
    const x = w * 0.5 + bend * (1 - near);
    g.fillRect(x - w * 0.018 * near, y, w * 0.036 * near, h * 0.09 * near);
    for (const side of [-1, 1]) g.fillRect(x + side * w * (0.05 + 0.75 * near), y - h * 0.3 * near, w * 0.02 * near, h * 0.3 * near);
  }
}

const SCENES = [hills, city, sea, road];
const WIDTHS = [48, 84, 150, 270];
const small = document.createElement('canvas');

/** Draw second `t` of video `v` at a quality level; low levels have fewer pixels. */
export function drawScene(canvas, v, t, level) {
  const w = WIDTHS[level];
  const h = Math.round(w * 16 / 9);
  small.width = w; small.height = h;
  SCENES[(v * 3 + Math.floor(v / 4)) % SCENES.length](small.getContext('2d'), w, h, t, v, PALETTES[(v * 5 + 1) % PALETTES.length]);
  const g = canvas.getContext('2d');
  g.drawImage(small, 0, 0, canvas.width, canvas.height);
}
