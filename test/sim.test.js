import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, drawWatch, makeSession, makeVideo, rng } from '../docs/lib/world.js';
import { Player, playSession } from '../docs/lib/player.js';
import { POLICIES, currentOnly, fixed, swipeAware, swipeChances } from '../docs/lib/policies.js';

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);
const flat = (seconds, leave) => ({ seconds, keep: Array.from({ length: seconds + 1 }, (_, t) => (1 - leave) ** t) });
const session = (over = {}) => ({ videos: [flat(10, 0.1), flat(10, 0.1), flat(10, 0.1)], watch: [10, 10, 10], network: [4000], rtt: 0, ...over });
const run = (player, seconds) => { for (let i = 0; i < Math.round(seconds / 0.05); i++) player.step(0.05); };

test('the same seed gives the same session, and another network keeps the viewer', () => {
  assert.deepEqual(makeSession('mobile', 7), makeSession('mobile', 7));
  assert.notDeepEqual(makeSession('mobile', 7).watch, makeSession('mobile', 8).watch);
  assert.deepEqual(makeSession('mobile', 7).watch, makeSession('train', 7).watch);
  assert.deepEqual(makeSession('mobile', 7).videos, makeSession('train', 7).videos);
});

test('watch times follow the curve of the video', () => {
  const random = rng(3);
  const video = makeVideo(random);
  const draws = Array.from({ length: 20000 }, () => drawWatch(video, random));
  for (const t of [1, 3, video.seconds - 1]) near(draws.filter(w => w > t).length / draws.length, video.keep[t], 0.015);
  assert.ok(Math.max(...draws) <= video.seconds);
});

test('swipe chances add up to one over the rest of the video', () => {
  const video = makeVideo(rng(9));
  for (const from of [0, 2, video.seconds - 1]) near(swipeChances(video, from, 80).reduce((a, b) => a + b), 1);
});

test('a chunk takes its size over the speed, and playback starts when it lands', () => {
  const player = new Player(session({ network: [900] }), currentOnly); // first pick is 450 kbit
  run(player, 0.5);
  assert.equal(player.have[0].length, 1);
  near(player.wait, 0.45, 0.051);
  assert.equal(player.stall, 0);
});

test('an outage freezes a started video and counts as frozen, not as a wait', () => {
  const player = new Player(session({ network: [4000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }), currentOnly);
  run(player, 15);
  const wait = player.wait;
  assert.ok(player.stall > 3);
  assert.ok(wait < 0.5);
});

test('kbit received never exceed what the network could carry', () => {
  for (const { run: policy } of Object.values(POLICIES)) {
    const s = makeSession('train', 21);
    const player = new Player(s, policy);
    run(player, 120);
    assert.ok(player.bits <= s.network.slice(0, 120).reduce((a, b) => a + b, 0) + 1e-6);
    assert.ok(player.usedBits <= player.bits + 1e-6);
  }
});

test('everything fetched for a skipped video counts as thrown away', () => {
  const player = new Player(session(), fixed(5, 5, 2));
  run(player, 8);
  player.swipe(); player.swipe(); // the second video was never shown
  const stored = player.have[1].reduce((sum, level) => sum + LEVELS[level], 0);
  assert.ok(stored > 0);
  assert.ok(player.bits - player.usedBits >= stored);
});

test('a policy is never sent past the end of a video or of the feed', () => {
  for (const [id, { run: policy }] of Object.entries(POLICIES)) {
    const s = makeSession('wifi', 4, 6);
    const player = new Player(s, p => {
      const pick = policy(p);
      if (pick) {
        const [v, c] = pick;
        assert.ok(v >= p.index && v < 6 && c >= 0 && c < s.videos[v].seconds, id);
        assert.equal(p.have[v][c], undefined, `${id} fetched a chunk twice`);
      }
      return pick;
    });
    while (!player.done) { player.step(0.05); if (!player.done && player.at >= s.watch[player.index] - 1e-9) player.swipe(); }
    assert.equal(player.waits.length, 6);
  }
});

test('swipe-aware prefers the next video when this one is about to be swiped away', () => {
  const state = leave => ({ videos: [flat(20, leave), flat(20, 0.1)], index: 0, at: 0, rate: 3000, run: v => (v ? 0 : 3) });
  const policy = swipeAware();
  assert.deepEqual(policy(state(0.6)), [1, 0]);
  assert.deepEqual(policy(state(0.01)), [0, 3]);
});

test('swipe-aware looks further ahead on a slow connection and waits on a fast one', () => {
  const state = rate => ({ videos: [flat(40, 0.02)], index: 0, at: 0, rate, run: () => 6 });
  const policy = swipeAware();
  assert.equal(policy(state(12000)), null);
  assert.deepEqual(policy(state(1500)), [0, 6]);
});

test('on fresh sessions swipe-aware starts more videos instantly than either fixed recipe', () => {
  for (const kind of ['wifi', 'mobile', 'train']) {
    const share = id => {
      let sum = 0;
      for (let seed = 9000; seed < 9030; seed++) sum += playSession(makeSession(kind, seed), POLICIES[id].run).instant;
      return sum / 30;
    };
    const aware = share('aware');
    assert.ok(aware > share('light') && aware > share('deep'), kind);
  }
});
