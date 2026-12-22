# Which of these touches are notes?

AutoPiano turns a bare table into a piano. A resting finger, a finger that hovers and a finger that plays look almost the same from above, so the instrument sometimes plays notes I never meant. This experiment asks a second detector to do better than the one the instrument uses today.

![Eight seconds of Bach. 39 attacks were played. The current tracker finds 34 and adds 19 false ones. The new detector finds 38 and adds 2.](docs/eight-seconds.svg)

**[Try both detectors in your browser](https://arekusumt.github.io/autopiano/research/contact/)** · synthetic hands and sound, nothing to install

## Result on a session it had never seen

I recorded eleven excerpts two days after the training takes: Bach, Liszt, Scriabin, Chopin, Beethoven and an improvisation. They hold 1,273 attacks. I froze the code and wrote the comparison down beforehand. It ran once.

| Detector | Precision | Recall | F1 at ±50 ms (95 % interval) | Quietest third found | False notes in a 3 s pause |
|---|---:|---:|---:|---:|---:|
| Current tracker at its best frame rate, 30 fps | 67.3 % | 82.8 % | 74.2 % (71.3 to 76.9) | 62.7 % | 3 |
| Current tracker, tap required | 99.1 % | 74.1 % | 84.8 % (82.3 to 87.2) | 39.6 % | 5 |
| **New detector, on the recording** | **95.9 %** | **95.5 %** | **95.7 % (94.8 to 96.6)** | **90.8 %** | **0** |
| New detector, as if live (picture 40 ms late) | 95.3 % | 97.8 % | 96.5 % (95.5 to 97.5) | 94.3 % | 0 |
| Microphone alone | 98.1 % | 98.6 % | 98.4 % (97.4 to 99.2) | 96.0 % | 0 |

Against the knock on the recording, the new detector has a median timing error of 4 ms and a 95th percentile of 21 ms. In music this dense, detections shifted at random still score between 39 and 49 %, so that is the floor to compare with.

**The microphone alone wins while I play in a quiet room**, by 2.6 points. The reference counts knocks that can be heard, which favours it, and nobody else was making noise. The picture earns its place when something else sounds. Between excerpts, with my hands mostly out of the picture, the microphone alone reported 84 attacks in 75 seconds. The new detector reported 5. Two of those were real: the opening notes of the first excerpt, which my own reference had marked as rest.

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
| The microphone teaches the eye | A knock says that some finger landed, without saying which one. The network learns from that hint alone, so nobody had to label a frame. |
| Evidence adds up | A clear knock can rescue a finger the camera barely saw. A finger that stops in the air needs more than its own motion. |
| Time comes from the sound | A camera frame lasts 17 to 33 ms, so its timing wobbles. In [one study](https://doi.org/10.1145/2986416.2986428), performers rated 10 ms of unsteady delay clearly worse than no delay. |
| No waiting period shared by both hands | A bass note and a melody note 50 ms apart are two attacks. |
| Neighbouring fingers are seen together | In pianists’ tapping, [the mechanics of adjacent fingers](https://link.springer.com/article/10.1007/s00221-006-0760-8) shape each other’s motion. |

## Where it fails

- **Other people’s knocks.** I laid the soundtrack of one take over the hands of another. The detector played 20 to 36 % of the foreign knocks, and 44 to 61 % with the camera 40 ms late.
- **Soft notes.** One in eleven of the quietest third is lost. In the synthetic diminuendo it drops the last three of 24, which the current tracker keeps.
- **Rest is not measured yet.** My target was less than one false attack per minute. Hands were in view for only 9 of the 75 seconds between excerpts, too little to claim any rate.
- **It often names the wrong finger.** In 11 strikes where I confirmed the finger, the detector agreed in 7, always with the correct hand. With the picture 40 ms late it agreed in 5 of 12. The current tracker agreed in 2 of 8. That is not enough to choose a key by finger.
- **Some lifts still sound.** Of nine false notes that I reviewed, five were fingers lifting.
- **One pianist, one table, one overhead camera.** The weights come from four takes of Bach and Liszt.

## What my own labels showed

I judged 44 short clips without knowing which detector each one came from. The six sampled attacks that the current tracker had missed and the new one had found were all real strikes. None of the current tracker's eight sampled false notes was. In seven of them the finger was lifting and in the other it was changing position.

Of nine attacks that the new detector had supposedly missed, I confirmed four. The labels are few and not perfect: two of six moments taken at random also got the answer “another finger strikes”.

Seen from above, a finger that strikes gets shorter, because its tip travels towards the palm. A finger that lifts gets longer. In 97 % of the comparisons between a strike and a lift from my labels, the strike had shortened the finger more (14 strikes, 19 lifts).

So I tried that rule on the current tracker. It needs nothing but the hand landmarks. With lifts out of the way, the tracker can also run at its highest sensitivity. The setting was chosen on the training takes. Session 02 had already been used once, so this is a second look and not an independent test.

| Current tracker, 30 fps | Precision | Recall | F1 | False notes | Quietest third found | False notes in a 3 s pause |
|---|---:|---:|---:|---:|---:|---:|
| As it is | 67.3 % | 82.8 % | 74.2 % | 513 | 62.7 % | 3 |
| The finger must shorten first, highest sensitivity | 88.1 % | 71.8 % | 79.1 % | 124 | 44.8 % | 0 |

Raising the sensitivity without the rule leaves 477 false notes, so the rule does the work. It buys silence and pays with quiet notes. It is available as a [small patch](bench/lift-rule.patch) that changes nothing until it is switched on.

## How it was checked

The reference comes from the sound, the abrupt stop of each finger and, for Bach, the score. It never uses the network. Events with only one kind of evidence count neither for nor against anybody. Its knocks were found offline with the same statistic the new detector listens with, which favours the new detector and the microphone. For Bach there is also a reference built without any sound: F1 is 87.3 % for the new detector, 86.2 % for the microphone alone, and 69.4 % for the current tracker or 79.2 % with a tap required.

After the run I found that my alignment with the score had slipped by a few notes in parts of Bach. I repeated the count without using the score at all. The order did not change: 75.0 % for the current tracker, 87.5 % with a tap required, 96.2 % for the new detector and 99.8 % for the microphone alone.

In these phone recordings the picture runs about 0.12 seconds ahead of the sound, which a live camera never does. The row marked “as if live” removes that advantage and delays the picture by 40 ms instead.

I also listened blind to pairs of clips with the same picture, piano, volume and pedal. I preferred the new detector in two passages and heard no difference in the third. The same test was too blunt to settle two timing corrections proposed during the analysis, so neither has been applied.

## Run it

```sh
node research/contact/run.mjs            # 36 checks, no dependencies
node research/contact/bench/scenes.mjs   # 15 gestures through both detectors
```

My recordings are private, so the table above cannot be regenerated from this repository. The code that produced it is [here](bench/heldout.mjs), with its [confidence intervals](bench/uncertainty.mjs).

## Use it in the instrument

`ContactDetector` answers the same `update()` call as [`src/contact.js`](../../src/contact.js), so either can sit behind the interface.

```js
import { ContactDetector } from './research/contact/src/detector.js';
import model from './research/contact/src/model.js';

const detector = new ContactDetector(model, { width, height, rate: audio.sampleRate });
detector.listen(samples, seconds);                                    // every audio block
const { hits, offs } = detector.update(hands, seconds, 0, sensitivity); // every camera frame
```

It needs only the hand landmarks that the instrument already computes. With those alone, at 30 frames per second and 50 ms late, F1 was 93.8 % on the development takes. Give it a first guess of the delay between sound and picture within about 60 ms, and it learns the rest while you play. To go back, create a `ContactTracker` again.

## Who did what

I set the question, played every take, chose what counts as a mistake, labelled 44 moments blind and judged the result by ear. Two AI coding agents worked on separate branches under my direction. One maintains the instrument. Claude Code was asked to challenge it, proposed this method and wrote the code.

[Development log](../../DEVELOPMENT.md) · [Experiment plan](../../EXPERIMENTS.md) · [AutoPiano](../../README.md)
