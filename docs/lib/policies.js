// A policy looks at the player and returns [video, chunk] to download next, or null to wait.

/** First chunk of video v that is missing, looking at most `ahead` seconds past `from`. */
function gap(player, v, from, ahead) {
  const video = player.videos[v];
  if (!video) return null;
  const end = Math.min(video.seconds, from + ahead);
  const c = from + player.run(v, from);
  return c < end ? [v, c] : null;
}
const now = player => Math.floor(player.at);

/** Only the video on screen. Nothing is ready when the viewer swipes. */
export const currentOnly = player => gap(player, player.index, now(player), Infinity);

/** Finish the video on screen, then the next ones whole. */
export function wholeVideos(player) {
  for (let k = 0; k < 4; k++) {
    const pick = gap(player, player.index + k, k ? 0 : now(player), Infinity);
    if (pick) return pick;
  }
  return null;
}

/** A fixed recipe: `current` seconds here, then the first `next` seconds of `count` videos. */
export const fixed = (current, next, count) => player => {
  for (let k = 0; k <= count; k++) {
    const pick = gap(player, player.index + k, k ? 0 : now(player), k ? next : current);
    if (pick) return pick;
  }
  return null;
};

/**
 * swipe[s] = chance the viewer leaves during second s from now, given they are at `from`.
 * What is left at the end of the video is a swipe there.
 */
export function swipeChances(video, from, horizon) {
  const left = video.keep[Math.min(from, video.seconds)] || 1;
  const chances = [];
  for (let s = 0; s < horizon; s++) {
    const t = from + s;
    if (t >= video.seconds) chances.push(0);
    else chances.push((video.keep[t] - (t + 1 === video.seconds ? 0 : video.keep[t + 1])) / left);
  }
  return chances;
}

/** Chance distribution of the sum of two waits, cut off at the horizon. */
function add(a, b) {
  const sum = new Array(a.length).fill(0);
  for (let i = 0; i < a.length; i++) for (let j = 0; i + j < b.length; j++) sum[i + j] += a[i] * b[j];
  return sum;
}

/**
 * For every candidate chunk, work out how likely it is to be on screen soon, count sooner
 * seconds for more, and fetch the best one. If nothing scores above `floor`, wait: there is
 * still time to fetch it later, and the viewer may swipe before it is needed.
 *
 * "Soon" depends on the connection. On a fast one a chunk can be fetched just in time, so
 * looking `margin` / rate seconds ahead is enough; on a slow one the player plans further.
 * `curve` says where the share of viewers still watching comes from.
 */
export const swipeAware = ({ margin = 25000, floor = 0.02, videos = 6, least = 4, most = 20, curve = video => video.keep } = {}) => player => {
  const horizon = Math.round(Math.min(most, Math.max(least, margin / player.rate)));
  let best = null;
  let bestScore = floor;
  let arrive = null; // arrive[s] = chance that video v comes on screen in second s from now
  for (let k = 0; k < videos; k++) {
    const v = player.index + k;
    if (!player.videos[v]) break;
    const { seconds } = player.videos[v];
    const video = { seconds, keep: curve(player.videos[v]) };
    const from = k ? 0 : now(player);
    const c = from + player.run(v, from);
    if (c < video.seconds) {
      const lead = c - from;
      const sooner = s => Math.max(0, 1 - (s + lead) / horizon);
      const soon = k ? arrive.reduce((sum, chance, s) => sum + chance * sooner(s), 0) : sooner(0);
      const score = soon * (video.keep[c] / video.keep[from]);
      if (score > bestScore) { best = [v, c]; bestScore = score; }
    }
    const swipe = swipeChances(video, from, horizon);
    arrive = arrive ? add(arrive, swipe) : swipe;
  }
  return best;
};

/** One average curve for every video, for when nothing is known about the video itself. */
const AVERAGE = [1];
for (let t = 1; t <= 60; t++) AVERAGE.push(AVERAGE[t - 1] * (1 - 0.035 - 0.2 * Math.exp(-(t - 1) / 2)));

export const POLICIES = {
  current: { name: 'Current video only', note: 'Downloads only what is on screen.', run: currentOnly },
  whole: { name: 'Whole videos in order', note: 'Finishes this video, then downloads the next three whole.', run: wholeVideos },
  light: { name: 'Fixed, light', note: '5 seconds here, then 2 seconds of the next 3 videos.', run: fixed(5, 2, 3) },
  deep: { name: 'Fixed, deep', note: '10 seconds here, then 3 seconds of the next 4 videos.', run: fixed(10, 3, 4) },
  aware: { name: 'Swipe-aware', note: 'Downloads whichever second is most likely to be needed soon.', run: swipeAware() },
  blind: { name: 'Swipe-aware, average curve', note: 'The same, but with one average curve for every video.', run: swipeAware({ curve: () => AVERAGE }) },
};
