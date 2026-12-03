/* <dk/platform/dsp_link.h>: the per-block callbacks of the DSP link (needs core/dsp-link). Hand-written.

   `dk_dsp_link_open(ctx, &dl)` in `init`; without core/dsp-link it returns DK_E_MISSING. `dk_dsp_link_set_tick(dl, cb)` sets the one callback
   `void cb(const volatile u16 *rec)` (0: off) that runs every block in the block interrupt with the copy of the previous DSP reply record. It must
   be a short C function with no allocation and no logging. Clear it in `fini`: the runtime drops a callback that still points into the module after
   `fini`, but a module should not rely on that.

   `dk_dsp_link_set_trig_tick(dl, cb)` sets the one trig callback `void cb(u32 trig, u32 release)` (0: off). It runs in the block interrupt, but only
   in a block where a voice was started or released: bit t of `trig` is a note-on of track t, bit t of `release` a note-off (the trig and release masks
   of the block frame the firmware sends to the DSP; sequencer trigs, retrigs, conditions and live trig keys all show up there). Idle blocks cost the
   link one test. The callback has the rules of the tick callback and calls no import: queue the event (a small ring of track and on/off) and send the
   MIDI message from the UI task with `dk_midi_send` (<dk/platform/midi.h>). The masks are halfwords of the frame at offsets the device file gives
   (`[digikit] link_trig_off`, `link_release_off`): a device without them returns DK_E_MISSING and the callback never runs, so a
   module checks the result and says that the feature is not there. The note number and velocity are not in the masks. */
#ifndef DK_DSP_LINK_H
#define DK_DSP_LINK_H
#include <dk/core/module.h>
#endif
