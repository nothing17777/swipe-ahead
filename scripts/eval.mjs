// Scores every policy on sessions that were not used to choose its settings.
import { writeFileSync } from 'node:fs';
import { makeSession, NETWORKS } from '../docs/lib/world.js';
import { playSession } from '../docs/lib/player.js';
import { POLICIES } from '../docs/lib/policies.js';

const SESSIONS = 200;
const FIRST_SEED = 5000; // settings were tuned on seeds 1000 to 1039
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const round = (x, digits) => Number(x.toFixed(digits));

const networks = {};
for (const [kind, { name }] of Object.entries(NETWORKS)) {
  const sessions = Array.from({ length: SESSIONS }, (_, i) => makeSession(kind, FIRST_SEED + i));
  const runs = Object.fromEntries(Object.entries(POLICIES).map(([id, { run }]) => [id, sessions.map(s => playSession(s, run))]));
  networks[kind] = { name, policies: {} };
  for (const [id, rows] of Object.entries(runs)) {
    const row = { name: POLICIES[id].name };
    for (const [key, digits] of [['instant', 4], ['wait', 3], ['frozen', 2], ['wasted', 4], ['megabytes', 0], ['quality', 0]]) {
      row[key] = round(mean(rows.map(r => r[key])), digits);
    }
    // Same sessions, so compare pair by pair against the deep recipe (95% interval).
    row.versusDeep = Object.fromEntries(['instant', 'frozen', 'wasted'].map(key => {
      const d = rows.map((r, i) => r[key] - runs.deep[i][key]);
      const m = mean(d);
      const half = 1.96 * Math.sqrt(mean(d.map(x => (x - m) ** 2)) / (d.length - 1));
      return [key, [round(m - half, 4), round(m + half, 4)]];
    }));
    networks[kind].policies[id] = row;
  }
  console.log(`\n${name}`);
  console.table(Object.fromEntries(Object.values(networks[kind].policies).map(({ name, versusDeep, ...r }) => [name, r])));
}
writeFileSync(new URL('../docs/results.json', import.meta.url), JSON.stringify({ sessions: SESSIONS, networks }, null, 1) + '\n');
