# swipe-ahead

A short-video feed has to download videos before you swipe to them. Too little and you wait; too much and the data is thrown away. This project decides **which second of which video to download next**, using how likely you are to swipe.

**[Try it: two phones, one connection, your swipe moves both](https://nothing17777.github.io/swipe-ahead/)**

![Two phones side by side with their downloaded seconds below](docs/img/share.png)

## Results

200 simulated sessions of 40 videos on each connection, all unseen while the settings were chosen. Every policy gets the same videos, viewer, network and quality rule.

| | Started instantly | | | Frozen, s per min | | | Data thrown away | | |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| | Wi-Fi | Mobile | Train | Wi-Fi | Mobile | Train | Wi-Fi | Mobile | Train |
| Current video only | 3% | 1% | 0% | 0.0 | 0.1 | 2.2 | 35% | 25% | 23% |
| Whole videos in order | 87% | 52% | 43% | 0.0 | 0.1 | 1.5 | 57% | 43% | 37% |
| Fixed, light | 98% | 89% | 87% | 0.0 | 0.2 | 4.5 | 20% | 17% | 16% |
| Fixed, deep | 96% | 85% | 81% | 0.0 | 0.1 | 2.7 | 31% | 25% | 23% |
| **Swipe-aware** | 100% | 94% | 90% | 0.0 | 0.1 | 2.6 | 17% | 23% | 25% |
| Swipe-aware, average curve | 100% | 94% | 90% | 0.0 | 0.1 | 2.6 | 17% | 23% | 26% |

- **It starts the most videos instantly on all three connections.**
- **It is not free on a bad connection.** On the train it throws away 25% of the data, against 23% and 16% for the fixed recipes. On mobile data the deep recipe freezes slightly less.
- **Knowing each video's own curve barely helped.** With one average curve for every video the results are almost the same. The gain comes from weighing swipe chances at all and from planning further ahead on slow connections.

`npm run eval` rebuilds `docs/results.json`, including 95% intervals for the paired differences, and CI checks that it matches.

## How it works

1. Each video has a curve: the share of viewers still watching after each second. From it comes the chance that the viewer swipes in each coming second.
2. Adding up those waits gives the chance that the next video, or the one after, is on screen within a few seconds.
3. Each candidate second is scored by how likely it is to be shown soon, and sooner counts for more. The best one is downloaded.
4. If nothing scores high enough the player waits, because the viewer may swipe before the data is needed. "Soon" is 4 seconds on a fast connection and up to 20 on a slow one.

| File | Contents |
|---|---|
| `docs/lib/world.js` | seeded videos, viewers and networks |
| `docs/lib/player.js` | the player: one download at a time, stalls, data accounting |
| `docs/lib/policies.js` | the policies being compared |
| `docs/feed.js`, `docs/scenes.js` | the page; the "videos" are drawn in code |
| `scripts/eval.mjs` | the comparison above |

The page and the evaluation run the same files. There are no dependencies.

```sh
npm test
npm run eval
npm start     # http://127.0.0.1:8790
```

## Limits

- Everything is simulated. Watch curves and network speeds are made up, not taken from a real app or a recorded network.
- Viewers swipe exactly as the curves say, and never swipe because of a freeze.
- The player downloads one second at a time over one connection and never cancels a download unless its video is gone.
- The two fixed recipes were picked from seven on the tuning sessions. Another recipe could do better on one connection.
