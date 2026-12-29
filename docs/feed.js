import { LEVELS as KBIT, makeSession, NETWORKS } from './lib/world.js';
import { Player } from './lib/player.js';
import { POLICIES } from './lib/policies.js';
import { drawScene } from './scenes.js';

const $ = id => document.getElementById(id);
const STEP = 0.05;
const ROWS = 6; // the last video, this one and four more
const LONGEST = 30; // seconds of a video that fit in a row

let kind = 'mobile';
let rival = 'light';
let auto = false;
let seed = 11;
let session;
const sides = ['left', 'right'].map(id => {
  const root = $(id);
  const feed = root.querySelector('.feed');
  const rows = Array.from({ length: ROWS }, () => {
    const li = document.createElement('li');
    const label = document.createElement('span');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    li.append(label, canvas); feed.append(li);
    return { li, label, canvas };
  });
  return { id, rows, player: null, seen: new Map(), canvas: root.querySelector('.screen canvas'), busy: root.querySelector('.busy'), end: root.querySelector('.end') };
});

function start() {
  session = makeSession(kind, seed, 400);
  sides[0].player = new Player(session, POLICIES[rival].run);
  sides[1].player = new Player(session, POLICIES.aware.run);
  for (const side of sides) side.seen.clear();
  $('left-name').textContent = POLICIES[rival].name;
  $('policy-note').textContent = `${POLICIES[rival].name}: ${POLICIES[rival].note}`;
}

function swipe() {
  for (const { player, seen } of sides) {
    seen.set(player.index, player.at);
    player.swipe();
  }
  if (sides[0].player.done) { seed++; start(); }
}

function drawRow({ li, label, canvas }, { player, seen }, v) {
  const video = player.videos[v];
  li.hidden = !video;
  if (!video) return;
  const offset = v - player.index;
  li.className = offset === 0 ? 'now' : '';
  label.textContent = ['Last', 'Now', 'Next'][offset + 1] ?? `In ${offset}`;
  const width = Math.round(canvas.clientWidth * devicePixelRatio);
  const height = Math.round(canvas.clientHeight * devicePixelRatio);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, width, height);
  const cell = width / LONGEST;
  const at = offset < 0 ? seen.get(v) ?? 0 : offset ? 0 : player.at;
  for (let c = 0; c < Math.min(video.seconds, LONGEST); c++) {
    const stored = player.have[v][c] !== undefined;
    const x = c * cell;
    const w = Math.max(1, cell - Math.max(1, devicePixelRatio));
    if (stored && c < at) g.fillStyle = '#14171c';
    else if (stored && offset < 0) {
      g.fillStyle = '#f6d3cf'; g.fillRect(x, 0, w, height);
      g.save(); g.beginPath(); g.rect(x, 0, w, height); g.clip();
      g.strokeStyle = '#cf3527'; g.lineWidth = 1.5 * devicePixelRatio;
      for (let d = -height; d < w; d += 4 * devicePixelRatio) { g.beginPath(); g.moveTo(x + d, height); g.lineTo(x + d + height, 0); g.stroke(); }
      g.restore();
      continue;
    } else g.fillStyle = stored ? '#1b5fd9' : '#e4e7eb';
    g.fillRect(x, 0, w, height);
  }
}

const seconds = s => (s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

function draw() {
  for (const side of sides) {
    const { player, rows, canvas, busy, end } = side;
    const v = player.index;
    const over = player.at >= player.videos[v].seconds - 1e-9;
    const chunk = Math.min(Math.floor(player.at + 1e-9), player.videos[v].seconds - 1);
    const level = player.have[v][chunk] ?? player.have[v][chunk - 1];
    if (level !== undefined) drawScene(canvas, v, player.at, level);
    else { const g = canvas.getContext('2d'); g.fillStyle = '#0f1216'; g.fillRect(0, 0, canvas.width, canvas.height); }
    const frozen = player.time > 0 && !player.playing && !over;
    busy.hidden = !frozen;
    end.hidden = !over || auto;
    rows.forEach((row, i) => (v === 0 && i === 0 ? (row.li.hidden = true) : drawRow(row, side, v - 1 + i)));
  }
}

function drawNumbers() {
  for (const { id, player } of sides) {
    // Include the video on screen, whose wait is over once it has started.
    const waits = player.started ? [...player.waits, player.wait] : player.waits;
    const totals = player.summary();
    const values = {
      instant: `${waits.filter(w => w <= 0.1).length} of ${waits.length}`,
      waiting: seconds(player.waits.reduce((a, b) => a + b, 0) + player.wait + player.stall),
      megabytes: `${totals.megabytes.toFixed(1)} MB`,
      wasted: `${(lost(player) / 8000).toFixed(1)} MB`,
    };
    for (const [key, value] of Object.entries(values)) document.querySelector(`[data-side=${id}][data-key=${key}]`).textContent = value;
  }
  const speed = sides[1].player.speed;
  $('speed').textContent = speed ? `${NETWORKS[kind].name}: ${(speed / 1000).toFixed(1)} Mbit/s right now, on each phone.` : `${NETWORKS[kind].name}: no signal right now.`;
}

/** Data for videos already gone that was never shown. What is still waiting may yet be used. */
function lost(player) {
  let waiting = player.job ? KBIT[player.job.level] - player.job.left : 0;
  for (let v = player.index; v < player.index + 7; v++) {
    const from = v === player.index ? Math.ceil(player.at - 1e-9) : 0;
    player.have[v]?.forEach((level, c) => { if (c >= from) waiting += KBIT[level]; });
  }
  return Math.max(0, player.bits - player.usedBits - waiting);
}

let last = 0;
let owed = 0;
let shown = 0;
function frame(time) {
  owed += Math.min(0.25, (time - last) / 1000);
  last = time;
  while (owed >= STEP) {
    owed -= STEP;
    for (const { player } of sides) player.step(STEP);
    if (auto && sides.every(({ player }) => player.at >= Math.min(session.watch[player.index], player.videos[player.index].seconds) - 1e-9)) swipe();
  }
  draw();
  if (time - shown > 200) { drawNumbers(); shown = time; }
  requestAnimationFrame(frame);
}

// Controls
function choices(root, current, pick) {
  for (const [id, { name }] of Object.entries(NETWORKS)) {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => { mark(id); pick(id); };
    button.dataset.id = id;
    root.append(button);
  }
  const mark = id => root.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  mark(current);
}
choices($('network'), kind, id => { kind = id; start(); });
for (const id of ['light', 'deep', 'whole', 'current']) $('rival').add(new Option(POLICIES[id].name, id));
$('rival').onchange = event => { rival = event.target.value; start(); };
$('swipe').onclick = swipe;
$('restart').onclick = () => { seed++; start(); };
$('auto').onclick = () => { auto = !auto; $('auto').setAttribute('aria-pressed', auto); };
addEventListener('keydown', event => {
  if (event.key !== 'ArrowDown' || event.target.closest('select')) return;
  if (scrollY > $('try').offsetHeight / 2) return;
  event.preventDefault();
  if (!event.repeat) swipe();
});
let wheelAt = 0;
for (const screen of document.querySelectorAll('.screen')) {
  let from = null;
  screen.onpointerdown = event => { from = event.clientY; screen.setPointerCapture(event.pointerId); };
  screen.onpointerup = event => { if (from !== null && from - event.clientY > 30) swipe(); from = null; };
  screen.onpointercancel = () => { from = null; };
  screen.addEventListener('wheel', event => {
    event.preventDefault();
    // One flick sends many wheel events; the next swipe counts after a short pause.
    if (event.deltaY > 0 && event.timeStamp - wheelAt > 250) swipe();
    wheelAt = event.timeStamp;
  }, { passive: false });
}
addEventListener('scroll', () => {
  const results = $('results').getBoundingClientRect().top < innerHeight / 2;
  document.querySelectorAll('nav a').forEach((a, i) => (i === Number(results) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
}, { passive: true });

// Results
const READING = {
  wifi: 'On a fast connection nothing freezes. Swipe-aware starts nearly every video at once and throws away the least data, because it can wait until a second is really needed.',
  mobile: 'Swipe-aware starts the most videos at once. The light recipe throws away less data but starts fewer videos at once and freezes more. The deep recipe freezes slightly less.',
  train: 'Swipe-aware starts the most videos at once, but it is not free: it throws away more data than either fixed recipe. It freezes about as much as the deep recipe, and much less than the light one.',
};
const results = await fetch('results.json').then(r => r.json());
function showResults(id) {
  const rows = Object.entries(results.networks[id].policies);
  $('table').tBodies[0].replaceChildren(...rows.map(([key, row]) => {
    const tr = document.createElement('tr');
    if (key === 'aware') tr.className = 'ours';
    const th = document.createElement('th');
    th.scope = 'row'; th.textContent = row.name; th.title = POLICIES[key].note;
    tr.append(th);
    for (const [text, share] of [[`${(row.instant * 100).toFixed(0)}%`, row.instant], [row.frozen.toFixed(1), row.frozen / 5], [`${(row.wasted * 100).toFixed(0)}%`, row.wasted]]) {
      const td = document.createElement('td');
      const meter = document.createElement('div');
      meter.className = 'meter';
      const bar = document.createElement('i');
      bar.style.setProperty('--p', `${share * 100}%`);
      meter.append(text, bar); td.append(meter); tr.append(td);
    }
    return tr;
  }));
  $('reading').textContent = READING[id];
}
choices($('result-network'), 'mobile', showResults);
showResults('mobile');

start();
requestAnimationFrame(time => { last = time; frame(time); });
