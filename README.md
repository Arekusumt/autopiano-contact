# Which of these touches are notes?

[![checks](https://github.com/Arekusumt/autopiano-contact/actions/workflows/checks.yml/badge.svg)](https://github.com/Arekusumt/autopiano-contact/actions/workflows/checks.yml)

[AutoPiano](https://github.com/Arekusumt/autopiano) turns a bare table into a piano. A resting finger, a finger that hovers and a finger that plays look almost the same from above, so the instrument sometimes plays notes I never meant. This experiment asks a second detector to do better than the one the instrument uses today.

I set the question, played the music and judged the results. Claude Code, an AI coding agent, proposed the method and wrote the code under my direction.

![Eight seconds of Bach. 39 attacks were played. The current tracker finds 34 and adds 19 false ones. The new detector finds 38 and adds 2.](docs/eight-seconds.svg)

**[Try both detectors in your browser](https://arekusumt.github.io/autopiano-contact/)** · synthetic hands and sound, nothing to install

## Result on a session it had never seen

I recorded eleven excerpts two days after the training takes: Bach, Liszt, Scriabin, Chopin, Beethoven and an improvisation. I had asked for a session to be kept back before any tuning. The code was frozen and the comparison written down beforehand. It ran once.

The reference confirms 1,273 attacks, the starts of notes or chords. **The new detector found 1,216 of them and added 52 false ones.** The current tracker found 1,054 and added 513. When it may play only if the microphone also hears a knock (“tap required”), it found 943 and added 9.

| Detector | Precision | Recall | F1 at ±50 ms (95 % interval) | Quietest third found | False notes in a 3 s pause |
|---|---:|---:|---:|---:|---:|
| Current tracker, 30 fps | 67.3 % | 82.8 % | 74.2 % (71.3 to 76.9) | 62.7 % | 3 |
| Current tracker, tap required, 60 fps | 99.1 % | 74.1 % | 84.8 % (82.3 to 87.2) | 39.6 % | 5 |
| **New detector, on the recording** | **95.9 %** | **95.5 %** | **95.7 % (94.8 to 96.6)** | **90.8 %** | **0** |
| New detector, as if live (picture 40 ms late) | 95.3 % | 97.8 % | 96.5 % (95.5 to 97.5) | 94.3 % | 0 |
| Microphone alone | 98.1 % | 98.6 % | 98.4 % (97.4 to 99.2) | 96.0 % | 0 |

Precision is the share of reported attacks that were real, and recall the share of real attacks found within 50 ms. F1 balances the two. The counts and the table leave out the 75 seconds without music, which are reported below. The pause comes after the fourth bar of Bach, with both hands in view. Each version of the current tracker is shown at the frame rate that suits it best. None of the 30 settings tried, with and without the tap, takes it past 86 %.

In music this dense, detections shifted at random still score between 39 and 49 %, so that is the floor to compare with. Against the knock on the recording, the new detector has a median timing error of 4 ms and a 95th percentile of 21 ms.

**The microphone alone wins while I play in a quiet room**, 98.4 % against 95.7 %. The reference counts knocks that can be heard, which favours it, and nobody else was making noise. But it cannot tell who knocked. In the 75 seconds without music it reported 84 attacks and the new detector 5. All of that gap comes from moments with no hand in view, when the new detector cannot play at all. With a hand in view, each reported five. Counting those seconds too, F1 would be 95.2 % for the microphone alone and 95.5 % for the new detector. The harder test, other people’s knocks while my hands are in view, is under [Where it fails](#where-it-fails).

## How it decides

```mermaid
flowchart LR
  C[Camera] --> M[Finger motion<br>in the axes of the hand] --> E[Eye<br>24-unit network]
  A[Microphone] --> O[Change of variance<br>every 2.7 ms] --> H[Ear<br>calibrated evidence]
  E --> S((sum of<br>evidence))
  H --> S
  S --> N[Attack, finger, time]
```

| Decision | Reason |
|---|---|
| The microphone teaches the eye | A knock says that some finger landed, without saying which one. In Bach the score showed which hand it was. In Liszt a first network, trained on Bach, helped to choose the knocks and the hand. Nobody had to label a frame. |
| Evidence adds up | A clear knock can rescue a finger the camera barely saw. A finger that stops in the air needs more than its own motion. |
| Time comes from the sound | A camera frame lasts 17 to 33 ms, so its timing wobbles. In [one study](https://doi.org/10.1145/2986416.2986428), performers rated 10 ms of unsteady delay clearly worse than no delay. |
| No waiting period shared by both hands | A bass note and a melody note 50 ms apart are two attacks. |
| Neighbouring fingers are seen together | In pianists’ tapping, [the mechanics of adjacent fingers](https://link.springer.com/article/10.1007/s00221-006-0760-8) shape each other’s motion. |

## Where it fails

- **It has never been played live.** Every figure on this page comes from recordings or synthetic hands. The instrument still uses the current tracker.
- **Rest missed its target.** I wanted less than one false attack per minute. In the 75 seconds without music the new detector played five notes. Two were real, the opening of the first excerpt, which the reference had marked as rest by mistake. Three were false. The current tracker played 28 in the same time. My hands were in view for only 9 of those seconds, so how often a resting hand triggers a note is still unknown.
- **Other people’s knocks, above all when the picture is late.** With the soundtrack of one training take laid over my moving hands in another, the detector played 20 to 36 % of the foreign knocks, and 44 to 61 % with the picture 40 ms late. Over my resting hands, in the pause of Bach, it played 1 % and 32 %. With the hand landmarks alone, which is all the instrument has, that becomes 7 % and 41 %. At 41 % it is no quieter there than the current tracker. Its weights were tuned on knocks mixed in the same way, so other noises may get through more often.
- **It often names the wrong finger, or two at once.** I confirmed the finger in 14 strikes. The detector played 11 of them and agreed in 7, always with the correct hand. With the picture 40 ms late it agreed in 5 of the 12 it played and chose the wrong hand twice. The current tracker agreed in 2 of 8. In Bach, where every attack is a single note, 63 of its 453 correct attacks also named a second finger, and 114 of 457 with the picture late. The table does not show this, because reports within 35 ms of each other count as one attack. So the finger alone cannot choose a key yet.
- **Soft notes.** One in eleven of the quietest third is lost. In the synthetic diminuendo it drops up to three of the last notes, which the current tracker keeps.
- **One pianist, one table, one overhead camera.** The weights come from four takes of Bach and Liszt.

## What my own labels showed

I judged 44 short clips without knowing which detector each one came from. A ring marked one fingertip, the one braking hardest at that moment, and I said what it was doing.

- **Six attacks that only the new detector had found.** The marked finger was striking in all six.
- **Six attacks that both had found.** The marked finger was striking in five and lifting in one.
- **Eight false notes of the current tracker.** The marked finger was never striking. In seven clips it was lifting and in the other it was changing position. It was also never the finger the tracker had played, so the labels do not show what caused those notes.
- **Nine false notes of the new detector.** The marked finger was lifting in five. In three others another finger did strike.
- **Nine attacks that the new detector had supposedly missed.** I confirmed four.
- **Six random moments, chosen away from any knock or detection.** In two I answered “another finger strikes”, so the labels are not perfect either.

Seen from above, a finger that strikes gets shorter, because its tip travels towards the palm. A finger that lifts gets longer. In 97 % of the comparisons between a strike and a lift from my labels, the strike had shortened the finger more (14 strikes, 19 lifts).

So that rule was tried on the current tracker: a finger must have shortened just before it may play. It needs nothing but the hand landmarks. The setting was chosen on the training takes, but the idea came from labels on the same eleven excerpts that it is scored on below. This is a second look and not an independent test.

| Current tracker, 30 fps | Precision | Recall | F1 | False notes | Quietest third found | False notes in a 3 s pause |
|---|---:|---:|---:|---:|---:|---:|
| As it is | 67.3 % | 82.8 % | 74.2 % | 513 | 62.7 % | 3 |
| The finger must shorten first, highest sensitivity | 88.1 % | 71.8 % | 79.1 % | 124 | 44.8 % | 0 |

The rule alone leaves 180 false notes. The highest sensitivity without the rule leaves 477. So the rule does most of the work. It buys silence and pays with quiet notes.

It is available as a [small patch](bench/lift-rule.patch) that changes nothing until it is switched on. Run `git apply bench/lift-rule.patch` and pass `0.05`, in palm widths, as the sixth argument of `update()`. The table uses that value with sensitivity 1.

## How it was checked

The reference for these eleven excerpts comes from the sound, the abrupt stop of each finger and, for Bach, the score. It never uses the network. Its knocks were found offline with the same statistic the new detector listens with, which favours the new detector and the microphone. Reports within 35 ms of each other count as one attack for every detector, so that a chord is one event.

The reference leaves out 589 events that were not clear enough to judge, such as a weak knock or a written note that no knock confirms. Outside Bach, a finger that stops without any knock is not excused, so a detector that plays there gets a false note. That also favours the detectors that listen. Excusing those stops as well would give the current tracker 81 % and the new detector 97 %.

For Bach there is also a reference timed only by the stops of the fingers, near score marks set earlier with the microphone. There F1 is 87.3 % for the new detector, 86.2 % for the microphone alone, and 69.4 % for the current tracker or 79.2 % with a tap required.

After the run, the alignment with the score turned out to have slipped by a few notes in parts of Bach. The count was repeated without using the score at all. The order did not change: 75.0 % for the current tracker, 87.5 % with a tap required, 96.2 % for the new detector and 99.8 % for the microphone alone.

In these phone recordings the picture runs about 0.12 seconds ahead of the sound, which a live camera never does. The row marked “as if live” removes that advantage, delays the picture by 40 ms and tells the detector that delay. It scores slightly higher, but it also lets about twice as many foreign knocks through. If the detector has to learn the delay from zero, F1 is 94.9 %.

Both rows of the new detector also read the optical flow of the video, which the instrument does not compute. With the hand landmarks alone, F1 is 95.6 % on the recording and 96.4 % as if live.

I also listened blind to three pairs of clips with the same picture, piano, volume and pedal. I preferred the new detector in two and heard no difference in the third, the passage in the figure above. Three pairs are too few to prove anything.

## Run it

```sh
node run.mjs            # 36 checks, no dependencies
node bench/scenes.mjs   # 15 gestures through both detectors
```

My recordings are private, so the tables above cannot be regenerated from this repository. The code that produced the first one is [here](bench/heldout.mjs), with its [confidence intervals](bench/uncertainty.mjs).

## Use it in the instrument

`ContactDetector` answers the same `update()` call as [`src/contact.js`](src/contact.js), so either can sit behind the interface. That file is AutoPiano's current tracker, copied here unchanged so that the comparison runs on its own. The example assumes that this repository sits next to AutoPiano.

```js
import { ContactDetector } from '../autopiano-contact/src/detector.js';
import model from '../autopiano-contact/src/model.js';

const lag = -0.05;   // first guess in seconds, negative when the picture arrives after the sound
const detector = new ContactDetector(model, { width, height, rate: audio.sampleRate, lag });
detector.listen(samples, seconds);                                         // every audio block
const { hits, offs } = detector.update(hands, seconds, peak, sensitivity); // every camera frame
```

It needs only the hand landmarks that the instrument already computes. With those alone, at 30 frames per second and 50 ms late, F1 was 93.8 % on the development takes. Set `lag` within about 60 ms of the real delay. The detector learns the rest while you play, and may lose some notes until it has. To go back, create a `ContactTracker` and remove the `listen()` line. The call to `update()` stays the same.

## Who did what

I set the question and the target, asked for a session to be kept back before any tuning, played every take, chose what counts as a mistake, labelled 44 moments blind and judged the result by ear. Two AI coding agents worked on separate branches under my direction. One maintains the instrument. Claude Code was asked to challenge it. It proposed this method, wrote the code, built the reference and ran the comparisons.

This experiment began inside AutoPiano and moved here with its history on 24 December 2026.

[Log of the experiment](LOG.md) · [AutoPiano's development log](https://github.com/Arekusumt/autopiano/blob/main/DEVELOPMENT.md) · [Experiment plan](https://github.com/Arekusumt/autopiano/blob/main/EXPERIMENTS.md) · [AutoPiano](https://github.com/Arekusumt/autopiano)
