# Log of the experiment · Which of these touches are notes?

Written for [AutoPiano's development log](https://github.com/Arekusumt/autopiano/blob/main/DEVELOPMENT.md) and moved here with the code. I play, set the questions and judge the results. AI coding agents propose methods and write and run the code under my direction.

![Eight seconds of Bach. 39 attacks were played. The current tracker finds 34 and adds 19 false ones. The new detector finds 38 and adds 2.](docs/eight-seconds.svg)

The contact tracker decides when a finger has struck the table. It is described in AutoPiano's log. It plays notes I never meant and loses quiet ones. A second detector now weighs what the camera sees against what the microphone hears. The eleven excerpts of session 02 had already helped me tune the title matcher, but neither contact detector had been adjusted on them. The code was frozen and both ran on them once.

**Of 1,273 attacks, the new detector found 1,216 and added 52 false ones. The current tracker found 1,054 and added 513.** In a single score that balances both kinds of error (F1), that is 96 % against 74 %. If the current tracker also demands a knock before it plays, it reaches 85 %. In the long pause after the fourth bar of Bach, with both hands in view, the current tracker played three notes. The new detector stayed silent.

Three results went against the new detector. While I play in a quiet room the microphone alone does slightly better, at 98 %. The target for rest was less than one false note per minute, and it was missed. The detector played three more, not counted above, in the 75 seconds without music. My hands were in view for only nine of those seconds, so I still cannot say how often a resting hand triggers a note. And a late picture weakens it. With another recording laid over my resting hands it played 1 % of the foreign knocks when the picture was in time. In the conditions of the live instrument, 40 ms late and with the hand landmarks alone, it played 41 %. It has never been played live. The next recording is designed to measure rest.

The run exposed a mistake in the reference too. In those 75 seconds the detector had in fact played five notes. The other two were real, the opening of the first Bach, which the alignment with the score had placed almost a second late.

Then I labelled 44 moments without knowing which detector they came from. Each clip marked one finger. In seven of the eight false notes sampled from the current tracker, that finger was lifting, although it was never the one the tracker had played. From above, a finger that strikes gets shorter and one that lifts gets longer. Teaching the tracker to ask for that shortening, with its sensitivity at the highest, cut its false notes on the same excerpts from 513 to 124. It also lost more quiet ones. The rule stays switched off until I have heard both.

The labels also set the next problem. I had confirmed the finger in 14 strikes. On the recording the new detector played 11 of them, always with the correct hand, but it named that finger in only 7. In Bach, where every attack is a single note, one in seven of its correct attacks also named a second finger.

[Method, failures and full table](README.md) · [Try both detectors in your browser](https://arekusumt.github.io/autopiano-contact/)
