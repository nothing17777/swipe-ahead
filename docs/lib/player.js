import { LEVELS } from './world.js';

const EPS = 1e-9;

/**
 * A feed player with one download at a time, in one-second chunks.
 * The policy decides which chunk comes next; everything else is the same for all policies.
 */
export class Player {
  constructor(session, policy) {
    Object.assign(this, session);
    this.policy = policy;
    this.time = 0;
    this.index = 0; // video on screen
    this.at = 0; // seconds played of it
    this.have = this.videos.map(() => []); // have[v][c] = quality level of a stored chunk
    this.job = null;
    this.rate = 1500; // estimated kbit/s, before anything has been measured
    this.started = false; // has the current video shown its first frame?
    this.wait = 0;
    this.nextAsk = 0;
    this.playing = false;
    this.waits = []; // seconds from each swipe to the first frame
    this.stall = 0; // seconds frozen after a video had started
    this.played = 0;
    this.bits = 0; // kbit received
    this.usedBits = 0; // kbit of chunks that were at least partly shown
    this.playedBits = 0;
  }

  get done() { return this.index >= this.videos.length; }
  get speed() { return this.network[Math.floor(this.time) % this.network.length]; }

  /** Seconds of video stored without a gap from chunk `from` on. */
  run(v, from) {
    let n = 0;
    while (this.have[v]?.[from + n] !== undefined) n++;
    return n;
  }

  swipe() {
    if (this.done) return;
    this.waits.push(this.wait);
    this.index++;
    this.at = 0;
    this.wait = 0;
    this.started = false;
    this.nextAsk = 0;
    // Bytes that already arrived for a video that is gone stay counted as waste.
    if (this.job && this.job.v < this.index) this.job = null;
  }

  /** The quality rule is shared, so policies differ only in the order of chunks. */
  level(slack) {
    const budget = this.rate * (slack < 2 ? 0.45 : slack < 6 ? 0.7 : 0.9);
    let level = 0;
    while (level + 1 < LEVELS.length && LEVELS[level + 1] <= budget) level++;
    return level;
  }

  #ask() {
    this.nextAsk = this.time + 0.2;
    const pick = this.policy(this);
    if (!pick) return;
    const [v, c] = pick;
    const slack = v === this.index ? c - this.at : 2 + c;
    const level = this.level(slack);
    this.job = { v, c, level, left: LEVELS[level], delay: this.rtt, from: this.time };
  }

  #download(dt) {
    let left = dt;
    while (left > EPS) {
      if (!this.job) {
        if (this.time + EPS < this.nextAsk) return;
        this.#ask();
        if (!this.job) return;
      }
      const job = this.job;
      const delay = Math.min(left, job.delay);
      job.delay -= delay;
      left -= delay;
      if (left <= EPS || this.speed === 0) return;
      const got = Math.min(job.left, this.speed * left);
      job.left -= got;
      this.bits += got;
      left -= got / this.speed;
      if (job.left <= EPS) {
        this.have[job.v][job.c] = job.level;
        const took = Math.max(0.01, this.time + dt - left - job.from);
        this.rate = 0.75 * this.rate + 0.25 * (LEVELS[job.level] / took);
        this.job = null;
        this.nextAsk = 0;
      }
    }
  }

  #play(dt) {
    const video = this.videos[this.index];
    if (this.at >= video.seconds - EPS) { this.playing = false; return; } // waiting for a swipe
    const chunk = Math.floor(this.at + EPS);
    const level = this.have[this.index][chunk];
    this.playing = level !== undefined;
    if (!this.playing) {
      if (this.started) this.stall += dt;
      else this.wait += dt;
      return;
    }
    if (!this.started || this.at - chunk < EPS) this.usedBits += LEVELS[level];
    this.started = true;
    const moved = Math.min(dt, chunk + 1 - this.at);
    this.at = moved >= chunk + 1 - this.at - EPS ? chunk + 1 : this.at + moved;
    this.played += moved;
    this.playedBits += moved * LEVELS[level];
  }

  /** Advance the clock. Steps should divide a second evenly, such as 0.05. */
  step(dt) {
    if (this.done) return;
    this.#download(dt);
    this.#play(dt);
    this.time += dt;
  }

  summary() {
    const swipes = this.waits.length;
    return {
      swipes,
      instant: swipes ? this.waits.filter(w => w <= 0.1).length / swipes : 1,
      wait: swipes ? this.waits.reduce((a, b) => a + b, 0) / swipes : 0,
      frozen: this.played ? (this.stall / this.played) * 60 : 0,
      wasted: this.bits ? 1 - this.usedBits / this.bits : 0,
      megabytes: this.bits / 8000,
      quality: this.played ? this.playedBits / this.played : 0,
    };
  }
}

/** Play a whole session with its recorded viewer. */
export function playSession(session, policy, dt = 0.05) {
  const player = new Player(session, policy);
  while (!player.done && player.time < 7200) {
    player.step(dt);
    if (!player.done && player.at >= session.watch[player.index] - EPS) player.swipe();
  }
  return player.summary();
}
