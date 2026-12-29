// The made-up world both players share: videos, a viewer and a network.
// Everything comes from a seed, so two policies can face exactly the same session.

/** Quality levels in kbit/s. */
export const LEVELS = [450, 900, 1600, 2800];

/** Small seeded random number generator (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const normal = random => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/**
 * `keep[t]` is the share of viewers still watching after t seconds; keep[0] is 1.
 * Early swipes are common, then the curve flattens. Viewers left at the end swipe there.
 */
export function makeVideo(random) {
  const seconds = 6 + Math.floor(random() ** 1.6 * 50);
  const early = 0.05 + random() * 0.3;
  const late = 0.01 + random() * 0.05;
  const keep = [1];
  for (let t = 1; t <= seconds; t++) keep.push(keep[t - 1] * (1 - late - early * Math.exp(-(t - 1) / 2)));
  return { seconds, keep };
}

/** How long one viewer watches: a draw from the video's curve, in seconds. */
export function drawWatch(video, random) {
  const u = random();
  for (let t = 1; t <= video.seconds; t++) {
    if (video.keep[t] <= u) {
      const share = (video.keep[t - 1] - u) / (video.keep[t - 1] - video.keep[t]);
      return Math.max(0.3, t - 1 + share);
    }
  }
  return video.seconds;
}

/** mean kbit/s, how much it moves, how often it drops out, dropout length (s), round trip (s) */
export const NETWORKS = {
  wifi: { name: 'Home Wi-Fi', mean: 12000, spread: 0.25, drop: 0, dropFor: 0, rtt: 0.03 },
  mobile: { name: 'Mobile data', mean: 4500, spread: 0.5, drop: 0.004, dropFor: 3, rtt: 0.07 },
  train: { name: 'On a train', mean: 2600, spread: 0.75, drop: 0.02, dropFor: 6, rtt: 0.12 },
};

/** Speed for each second. The log of the speed wanders and is pulled back to its mean. */
export function makeNetwork(kind, seconds, random) {
  const { mean, spread, drop, dropFor } = NETWORKS[kind];
  const speed = [];
  let x = normal(random) * spread;
  let out = 0;
  for (let t = 0; t < seconds; t++) {
    x = 0.85 * x + Math.sqrt(1 - 0.85 ** 2) * spread * normal(random);
    if (out > 0) out--;
    else if (random() < drop) out = 1 + Math.floor(random() * 2 * dropFor);
    speed.push(out > 0 ? 0 : mean * Math.exp(x - spread ** 2 / 2));
  }
  return speed;
}

export function makeSession(kind, seed, count = 40) {
  // Separate streams: changing the network never changes the videos or the viewer.
  const videoRandom = rng(seed * 3 + 1);
  const viewRandom = rng(seed * 3 + 2);
  const videos = Array.from({ length: count }, () => makeVideo(videoRandom));
  return {
    kind,
    videos,
    watch: videos.map(video => drawWatch(video, viewRandom)),
    network: makeNetwork(kind, 1800, rng(seed * 3 + 3)),
    rtt: NETWORKS[kind].rtt,
  };
}
