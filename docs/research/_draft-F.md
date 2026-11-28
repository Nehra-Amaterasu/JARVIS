# Draft F: the Core face

## 2026-11-28: the Core face: a figure and a motion per voice state, driven by real levels

**Question.** The owner (28 Nov, on two screenshots of JARVIS > Core > Talk): the circle is JARVIS's face and it is ugly; the
wave does not follow his voice; listening, transcribing, thinking and speaking need separate animations; a neutral pose that
still moves; the voice path is no longer readable at a glance; ASCII art for these sections. One screenshot showed the face
"speaking" with "SPEAKER no level" beside it: the wave moved with no level behind it.

**What was wrong (read from the code, not assumed).**
- The waves (four sine lines through the orb) ran a fixed calm loop in every awake mode, so "speaking" moved whether or not a
  level existed. Writing and thinking drew the same picture (two orbiting arcs). The modes differed by amplitude and speed, not
  by shape.
- The mic level mapping was `level x 4`, which saturates at a `level` of 0.25; the core's `level` is `norm(block) x 10`, about
  1 to 10 for a normal voice, so every syllable drew as full scale.
- The voice path: in the classic look (before git a917970, 25 Nov) the ribbon sat right under the picture, each step with its
  seconds and a track filling against its median. v3 moved all of that one tray to the right and left four 11 px lamps with
  no number under the orb, the running one only blinking. That is what he lost.

**Vocabularies tried** (drawn in the gallery, entry `section/CoreFace`, from the same formations so the comparison is fair):
- A. A round dot-matrix display: a 19 x 19 grid of dots clipped to a circle (277 dots), each state a formation of lit dots.
- B. Character cells: the same field as mono characters (` .:-=+*#`), an ASCII face.
- C. One ring of 48 dots (the kit's DotRing language), the field sampled on the ring only.
- Chosen: **A**. B reads as a terminal screenshot at 200 px and its characters shimmer between weights as the field moves; it
  also needs a mono font to land on a square grid, which the reading face does not give. C cannot tell writing from speaking or
  listening from ready: one ring has no inside, so every state collapses to "which dots of the ring are lit". A has an inside
  and an outline, so a state can be a shape (a disc, rings, lines, columns, a comet) and the shape alone carries the state. It is
  also the system's own signature after the reset (the kit's dot art), in the instrument-display manner the owner named.

**The eight states.**

| Mode | Figure | Motion (duration, easing) | What drives it |
|---|---|---|---|
| asleep | a short dim dash across the middle (7 dots at 0.42) | still; the rim sits lower | nothing: no loop runs |
| waking | dots switching on from the centre outward, with a fixed grain per dot | a bloom every 2.4 s; each dot up in 0.36 s linear, out in 1.2 s, squared (ease-out) | the core says `booting` |
| ready | a small disc at the centre (radius 2.2 to 2.8 cells) and a faint halo | breathes, 4.8 s, cosine (ease in-out) | awake, waiting for the wake word |
| listening | three rings travelling inward from the rim to a steady centre dot | one ring every 0.6 s, 1.8 s rim to centre, constant speed | MIC level: ring brightness 0.36 to 1 and half-width 0.55 to 1.3 cells, in the accent |
| writing | four lines of dots with word gaps, typed left to right | a cursor one dot at a time over 2.4 s, the full page held 0.4 s (2.8 s cycle) | the core says `transcribing` |
| thinking | one comet on a ring of radius 6, a 1.8 rad tail, a dim centre | a lap in 1.6 s, eased by a sine on the angle (gathers and releases speed) | `thinking` or `replying` |
| speaking | vertical columns mirrored about the middle | neutral: columns fixed at 1.5 cells each way, light travelling outward, 2.0 s | SPEAKER bands: one column per band, low frequencies at the centre, times the envelope; in the accent |
| fault | a broken ring (every other dot) and an exclamation mark, in the fault ink | still; the rim sits lower | nothing: no loop runs |

A change of mode cross-fades one formation into the next in 240 ms, ease-out cubic. Neutral to live (a level arriving or going
stale) mixes in 200 ms (the view's `--s3-d-state`).

**The level, honestly.** Only listening and speaking read a level, and only while voiceState says `measured` (a non-final frame
under 400 ms old on that channel). Then a follower with **attack 60 ms** and **release 280 ms**: the mic sends one scalar every
80 to 96 ms, so an attack under one frame shows a syllable's onset on the frame it arrives; a release of about three mic frames
keeps the dots from strobing at 12 Hz between frames and is still shorter than a syllable plus a frame, so a pause reads as a
pause. The speaker's bands are already smoothed on ingest (40 ms up, 160 ms down, jarvis/voice). The mic scalar now maps on a
log scale with its floor 50 dB under the voice module's full scale (10): the core's silence threshold 0.04 lands at 0.04, a
quiet word (0.5) at 0.48, a loud one (5) at 0.88. With no level the face runs its neutral motion, in which the SHAPE never
changes and only light travels, and the level row shows a hollow ring of dots and the words "no level". The accent is used for
the live level's dots and the level row's lit dots, and for nothing else.

**What the engine sends today (read from core/jarvis.py, core/playback.py, app/jarvis_app/core.py, and the engine lane's note of
28 Nov 20:55).**
- Mic: `level` {level, threshold}, about 10 to 12.5 a second while recording (core/jarvis.py emits at most every 0.08 s). The
  core also computes `speech_prob`, `vad_threshold`, `speaking` on the Silero path, but the app relays only `level` and
  `threshold`. No `rms_db`, no `t`, no `seq`, no bands. The face uses the level and draws the threshold as one raised dot on the
  level row.
- Speaker: `out_level` {t, seq, sr, rms_db, peak_db, bands (24), lat_ms, final} at 20 a second, only when the core was started
  with `JARVIS_OUT_LEVEL` on; it is off by default and nothing in the app turns it on. So in normal use speaking has no level:
  the "SPEAKER no level" of the screenshot. The face now shows that as speaking's neutral pose with the mark.
- Stages: the `state` word on every change (the store applies it); `timing` per stage only after the stage ends. The face's
  mode and the running step come from the state word.

**Frame cost (measured).** e2e/core-face.spec.ts, Chromium (Playwright), 1366 x 768, DPR 1, the whole app on the page, 3 s per
mode, Chrome's own counters (CDP Performance.getMetrics) divided by the frames the page actually drew (a rAF counter). The
synthetic level is generated by the test and enters through the same /ws/events socket and parser a real frame takes (mic
`level` at 12.5 a second, speaker `out_level` at 20 a second).

| Mode | Main thread per frame | per second | script | style | layout | layouts a second |
|---|---|---|---|---|---|---|
| asleep (the face's loop off: the page's floor) | 0.32 ms | 19.7 ms | 0.10 | 0.01 | 0 | 0 |
| listening, measured mic level | 1.53 ms | 91.9 ms | 0.34 | 0.24 | 0.05 | 1.3 |
| speaking, measured speaker bands | 1.54 ms | 94.5 ms | 0.34 | 0.17 | 0.13 | 5 |
| thinking (no level) | 0.98 ms | 61.5 ms | 0.21 | 0.15 | 0.04 | 1.7 |

So the face itself costs about 1.2 ms of main thread per displayed frame while it follows a voice (budget in the test: under 3 ms
over the floor). The first run measured 7.3 ms a frame while listening; three changes brought it down, each kept with its number
in a comment: the loop draws 30 frames a second, not 60 (a dot display steps by whole dots, a ring moves 0.17 of a cell a frame);
the level row's lit dots are written only when a whole dot changes (writing the custom property every frame cost 1.75 ms of style
a frame); the running path cell breathes as one composited box instead of a per-dot stagger on svg circles. Layouts per second
come from the level words (at most 4 a second) and the store's own updates, not from the face.

**Seen as pictures.** Every state as a still and as six frames across one cycle (`$TEMP/ui-face-shots`: `<state>.png`,
`<state>-strip.png`, `states.png`, `states-reduced-motion.png`), the measured and the "no level" poses
(`listening-live.png`, `speaking-live.png`, `speaking-nolevel.png`), the light ground (`talk-light-writing.png`,
`talk-light-stopped.png`), the empty talk, the conversation, and 390 px. Changes the pictures forced: the first listening rings
(half-width 0.55 cell, brightness 0.36) fell between the grid's rows and read as scattered dots, so 0.85 and 0.48; a grainy
"bloom" for waking read as noise, so a clockwise sweep; a flat neutral band for speaking read as a second asleep dash, so a fixed
spindle; writing's untyped lines at 0.16 vanished at the page's reset, so 0.26; the path and the sleep key wrapped to two rows.

**What was not verified.**
- A real voice. Every level here was generated by a test (a formula) or a fixture. How the log mapping of the mic scalar feels on
  his microphone, in his room, is not known until he talks to it.
- The speaker level in normal use: it needs the core started with `JARVIS_OUT_LEVEL` on (off by default). Until then speaking
  always shows its neutral pose and "SPEAKER no level", which is the honest picture of what is sent.
- Frame cost on his laptop under load (six chats open, the app's own work). Measured once in Playwright's Chromium on this
  machine, with nothing else open.
- Forced colours and high contrast were not looked at as pictures (the canvas reads CanvasText through the probe there).
- Package K's new palettes: the face reads `--ink`, `--accent` and `--fault` live and repaints on any attribute change of the
  root, proven on the light ground; it was not seen with K's palettes, which were not merged.
- The gallery entry (`section/CoreFace`) was type-checked and collected by the gallery's unit test, not opened as a picture.

**What it changed.** The orb's waves are gone; the face is a dot display in `face.ts` (pure, unit-tested) painted by
`facePaint.ts` on one canvas; the level row and the voice path under it were rebuilt; the mic scalar mapping is logarithmic. The
engine request is in the report of package F.
