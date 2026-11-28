# 160: MIDI out for the notes of a playing pattern (DT2 1.17)

Question: can digikit make the Digitakt II send MIDI notes for the audio-track trigs its sequencer plays? All addresses are DT2 OS 1.17
main OS (`section_3_MAIN_OS.bin`, base 0x40000400). The disassembly came from `tools/coldfire/disasm.py`, and callers from
`tools/coldfire/refscan.py`, because there is no Ghidra database on this machine. Marks: **[D]** read once from the image bytes, not yet
checked by a second agent; **[O]** open.

## Earlier attempts

- digikit has no earlier attempt: nothing in `docs/findings`, `docs/handovers`, `docs/plans` or the git history (`--all`, grep for MIDI,
  note, trig, sequencer), and no branch for it.
- The closest earlier work is in the user's Ableton toolkit sessions (Nov 2026, outside this repo). Those set TRIG KEY DST to INT+EXT so
  that the trig keys send notes. The gig setup then settled on "Live is the only sequencer (the Elektron patterns stay empty)". So the
  practical answer then was that stock DT2 sends no notes for pattern playback on audio tracks.
- Finding 04 (1.16) already saw that pressing PLAY never reaches the panel note path `FUN_4011fe12`. The sequencer's audio note route
  was left as "a third, still-unidentified route" **[O]**.

## What the stock firmware does

- MIDI CONFIG > PORT CONFIG offers OUTPUT TO, OUTPUT CH (AUTO CH / TRK CH), PARAM OUTPUT, ENCODER DEST, TRIG KEY DST and MUTE DEST
  (strings at image offsets 0x23fb98 to 0x23fbd3). None of them sends notes for pattern playback. **[D]**
- Channel-message senders beside `cf.midi.fn.send` (0x40121adc): note-on 0x40121b68 `(ch, note, vel)`, note-off 0x40121bd4
  `(ch, note)`, CC 0x40121c2c, NRPN 0x40121c74. All of them send to port 1. 0x40121aa0 resolves port 1 from the settings to 2 (USB),
  3 (DIN) or 4 (both). **[D]**
- The note-on sender has one caller: the live trig path 0x4005c5e8 `(obj, track, note, vel, ...)` (KeyboardView on 1.16). That path
  calls the internal note queue 0x401200f2 unless the setting read through 0x4004c776 (settings +0xdc) is 2. It sends the note-on when
  that setting is not 0 and a flag (0x4005b336 / 0x400f55b4) is clear. This is TRIG KEY DST (INT / INT+EXT / EXT) **[D]**. The flag's
  meaning is **[O]**. The channel comes from 0x40121984(track), which uses the auto channel or the track channel (0x4004ca26 picks). The
  matching note-off is at 0x4005c6b0.
- MIDI tracks have their own output engine around 0x40127e5a to 0x4012d3a0. It sends to DIN and USB by the mask at 0x44e3b9e0
  (0x4012bc74), flushes buffers at 0x44e26650 and 0x44e26a51, and covers bank/program, CC and all-sound-off. It does not go through
  0x40121b68. **[D]** (which buffer is which port is **[O]**)

## The tap: the block frame

- The block interrupt handler `cf.link.fn.block_isr` (0x4002dd0c) sends a prepared frame first: `cf.link.fn.frame(0x802, 0x80005348,
  0xabc, 0x8000488c)` at 0x4002dd74. Later in the same handler it builds the next frame. At 0x4002eaa0 to 0x4002eac6 it writes:
  - +0x22 (0x8000536a) = trig mask, bit t = track t note-on
  - +0x24 (0x8000536c) = release mask
  - +0x26 (0x8000536e), +0x28 (0x80005370) and +0x2a (0x80005372), the one-shot words of finding 15

  This is the same layout as 1.16 (finding 15). **[D]**
- `core/dsp-link` already hooks that call on 1.17 (`cf.link.hook.block_isr.frame_call`, it has run on hardware). Its `dl_tick(len, src,
  reclen, rec)` receives `src` = 0x80005348, the frame with these masks, 1500 times a second. Today a module's tick callback only gets
  `rec`.
- Because this tap sits after the sequencer, it sees every voice trigger the DSP plays: sequencer trigs, retrigs, conditions and micro
  timing. Live trig keys show up there too. **[D]** by reading the code. Not yet traced in the emulator **[O]**.

## Path, payoff, confidence

1. `core/dsp-link`: a second per-block callback that gets the frame (`src`, `len`) as well as `rec`. It is a small change, but in a
   firmware-facing area, so it needs its assembly case and the dsp-link device tests.
2. A `midi-out` service. Its frame callback (interrupt context: no allocation, no logging) pushes (track, on/off) into a ring, taken
   from the trig and release masks. The runtime's UI-loop tick drains the ring through `Platform::midi_send` / `cf.midi.fn.send(3, msg, 1)`,
   which takes the TX mutex and so cannot run in the interrupt. The service caches the 16 track channels (0x40121984 or the track channel
   getter) on the UI task.
3. Tests: a unit test of the mask-to-event logic over a fake, an assembly case, and a device test on the emulator that plays a pattern
   and checks `midi.out` events (coupled-run already reports `midi.out_events`).

Payoff: pattern notes on DIN and USB on the track channels, recordable in a DAW. That is the feature the Ableton setup lacked.
Confidence: high that the trig mask is the right signal and that sending works (stock senders, a hook already in place). Medium on the
open parts:

- the note number: either a per-track map, or the track's NOTE value, whose place in the frame or kit is not yet found
- velocity
- whether the release mask lines up with the trig length (note-off timing)
- drain jitter: the UI loop period is not measured, a few ms is expected
- double sends with TRIG KEY DST = INT+EXT

Effort: about 2 to 3 days with tests on DT2. DN2 needs its own frame check. This is not a small change, so nothing is implemented here.

Recommended next step: one bounded emulator run (`dk:dev` or the coupled run) that logs frame+0x22/+0x24 while a 4-step pattern plays.
It would confirm the masks and the release timing on 1.17 before any code is written. Then build steps 1 to 3, iterating on the
emulator. Run on the device only after the user agrees.
