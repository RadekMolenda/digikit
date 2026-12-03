/* <dk/platform/midi.h>: MIDI output of the device. Hand-written.

   `dk_midi_send(msg, len)` sends one channel voice message (1 to 3 bytes, the first a status byte 0x80 to 0xEF: note off and on, aftertouch,
   control change, program change, channel pressure, pitch bend) to the device's configured MIDI output. It uses the port that the firmware's own
   note, CC and NRPN senders use; the MIDI settings (OUTPUT TO) resolve it to USB, DIN or both, so a message goes where the stock firmware sends the
   notes of the trig keys. It runs in the UI task only: the firmware's sender takes the MIDI TX mutex and waits when the TX ring is full, so never call it
   from an interrupt callback (such as the DSP link's trig callback): queue the message and send it from a UI tick (`dk_ui_tick`).
   Returns 0, or DK_E_CONTRACT for a null `msg`, a length outside 1..3 or a byte string that is not a channel voice message (SysEx, system common and
   realtime bytes are refused). */
#ifndef DK_MIDI_H
#define DK_MIDI_H
#include <dk/core/module.h>
#endif
