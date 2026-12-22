# Contact detection by evidence (experimental)

An alternative to `src/contact.js` with the same `update()` contract. The eye (a 24-unit network on finger motion) says who is landing; the ear (a variance-ratio statistic on raw sound) says when. Log-odds add up. There is no refractory period shared by both hands.

Run `node research/contact/run.mjs`. `node research/contact/bench/scenes.mjs` prints every synthetic gesture through both trackers.

## Development results, real camera, +-50 ms

Four private takes, 713 attacks, each read by a network that never saw it. Chords count once.

| Detector | Precision | Recall | F1 |
|---|---|---|---|
| Current tracker, 60 Hz, clocks aligned, best constant offset | 65.4 % | 77.1 % | 70.8 % |
| Ear alone, best threshold on these takes | 96.8 % | 92.3 % | 94.5 % |
| Fusion, file order | 97.5 % | 91.3 % | 94.3 % |
| Fusion, simulated camera 40 ms late | 96.3 % | 94.7 % | 95.5 % |

Median absolute error of the fusion 2 ms, 95th percentile 14 to 19 ms.

## Read this before believing the table

- **These are development numbers.** The held-out session has not been run. Networks are cross-validated; the five fusion weights were fitted on all four takes.
- In a quiet room the ear alone is as good as the fusion. Most reference times come from the sound, which favours it. The eye earns its place by naming the finger and by rejecting foreign knocks.
- That rejection is partial. With another take's soundtrack over moving hands, 20 to 36 % of foreign knocks still play, and 44 to 61 % when the camera is 40 ms late. With still hands, none did in the synthetic test.
- One pianist, one table, camera overhead. Soft notes are still lost.
- Rest in real film is too short here to claim a false-attack rate.
