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
  timing. Live trig keys show up there too. **[D]** by reading the code; retrigs, conditions and micro timing are not traced **[O]**.

## Emulator check (2026-11-28)

The coupled DT2 1.17 run of scenario `dt2-rec-play` (`tests/scenarios/dt2.json`: grid record of trigs 1, 5, 9 and 13 on track 1, then
PLAY, 6 s) with `DIGI_WRITE_WATCH=0x8000536a-0x80005370`, stock image, default tempo 120 BPM:

- Each word is written once per block, 9000 times in 6 s (1500 blocks/s): +0x22 only by 0x4002eaa0, +0x24 by 0x4002eac0 and +0x26 by
  0x4002eab0. **[D]**
- The trig mask +0x22 is nonzero in 11 blocks, all with the value 0x1 (track 1). The trigs are 750 blocks apart (0.5 s = 4 steps at
  120 BPM), as recorded. **[D]**
- The release mask +0x24 is 0x1 exactly 188 blocks after each trig (0.125 s = one 1/16 step, the default trig length). So the release
  mask gives the note-off at the gate length. **[D]**
- +0x26 is 0x1 in the same blocks as the trig mask. **[D]**
- The note number and velocity are not in these words; they are still **[O]**.

Setup on a machine without earlier inputs: `mise run gen:core`, `mise run emu:ready -- dt2`, an empty card image (`mise run
dev:plusdrive -- build EMPTY_DIR -o out/plusdrive/dt2-empty.img --syx ...`), `mise run perf:aot -- dt2 --card-image ...` and
`verify_build cores --device dt2`, about 15 minutes in all. `emu:ready` needs the text of the ADSP-2156x Hardware Reference in
`out/refs/`. The revision analog.com serves now (2453 pages) adds a generic DDE register table at DMA35's addresses. Its two reset
values (DDE_CFG 0x220, DDE_STAT 0xb000) conflict with DMA35's own rows, and `tools/sharc_dev/sharc_mmr_reset.py` stops on them. This run
dropped the DDE_ rows from the extracted text, which keeps DMA35's values (the same ones that Rev 1.0, with 2331 pages, gives).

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
Confidence: high that the trig mask is the right signal and that the release mask gives the note-off at the trig length (both measured
in the emulator, above), and that sending works (stock senders, a hook already in place). Medium on the open parts:

- the note number: either a per-track map, or the track's NOTE value, whose place in the frame or kit is not yet found
- velocity
- drain jitter: the UI loop period is not measured, a few ms is expected
- double sends with TRIG KEY DST = INT+EXT

Effort: about 2 to 3 days with tests on DT2. DN2 needs its own frame check. This is not a small change, so nothing is implemented here.

Recommended next step: the masks and the release timing are now confirmed in the emulator, so build steps 1 to 3, iterating on the
emulator. Before step 2, find the track's note and velocity (frame words past +0x2a or the kit), or start with a fixed per-track map.
Run on the device only after the user agrees.

## Implementation (steps 1 to 3, v1)

- Imports (SDK 0.13.7): `dk_dsp_link_set_trig_tick(dl, cb)` with `void cb(u32 trig, u32 release)` (core/dsp-link; DT2 only, the DN2 answers
  DK_E_MISSING) and `dk_midi_send(msg, len)` (UI task only).
- Module `digikit/midiout` (`modules/tool/digikit/midiout`, ports and targets `dt2-1.17` only, so it is not offered on the DN2 and `init` fails with
  DK_E_MISSING there anyway). The callback pushes (trig, release) into a 64-entry single-producer ring (`midiout_logic.c`, drops counted, no calls);
  a UI timer (`dk_ui_tick`, period 1 ms, the smallest the SDK takes; the UI loop makes it about 8 ms in practice) drains it: per event the releases
  first, then the trigs; a trig on a sounding track sends note-off first. Channel = track + 1, note 60, velocity 100 (constants in `midiout_logic.h`).
  `fini` clears the callback, stops the timer and sends note-off for every sounding note. Host tests: `tests/logic.test.ts` (ring, two tracks,
  retrig, silent release, overflow, flush).
- Device test `tests/midiout.device.test.ts` (DT2, SHARC, emulator): after trigs 1/5/9/13 were recorded, nothing reaches `midi.out` while stopped; after
  PLAY the DIN bytes hold `90 3C 64` / `80 3C 00` pairs on channel 1, alternating, at least two pairs. The default OUTPUT TO routes to DIN in the emulator,
  no change needed. **[D]** (emulator)
- Seen in the same run: note-ons and note-offs on other channels (3, 4, 7, 9, 13, 14, 16) in the first seconds of PLAY, 39 messages in all. The test
  asserts channel 1 only. Whether the card's default project has trigs on those tracks, or the masks carry more than the pattern's trigs, is **[O]**.
- Still open **[O]**: note number and velocity from the track (fixed 60 and 100 now); double sends with TRIG KEY DST = INT+EXT; the drain jitter is
  not measured (the test waits on the bytes, not on time).

## On a Digitakt II (2026-12-03)

Image: the device patch set at f452443fd (runtime 0.13.7, image id 0b63e894da4c19cd), flashed with `patchkit flash --port "Digitakt II"`;
`digikit/midiout` uploaded to `modules/tool/digikit-midiout.dkm` and selected next to pluck, tb303 and debug (all four loaded, 0 faults). The
user's own pattern playing, 20 s on the USB MIDI input "Elektron Digitakt II": **[D]**

- 152 note-ons and 152 note-offs, note 60, velocity 100, on channels 1 to 4 (the tracks with trigs in that pattern).
- The pattern repeats every 1.0 s; events sit on a 0.125 s grid (1/16 steps at 120 BPM) to within about 5 ms in the first 2.5 s listed.
- Each note-off follows its note-on by about one step, the trig length.
- With the patch flashed, the flash tool's own activation check did not see the system package's reboot ("activation unconfirmed"); INFO and the
  module listing afterwards showed the runtime and the modules loaded, so no repair was needed.
