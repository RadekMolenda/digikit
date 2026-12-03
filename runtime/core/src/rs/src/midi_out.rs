//! Import `dk_midi_send(msg, len)`: one channel voice message to the device's configured MIDI output.
//!
//! The firmware's own senders for note, CC and NRPN send to port 1, which the firmware resolves from the MIDI settings (OUTPUT TO) to USB, DIN or both
//! (docs/findings/160-dt2-midi-out-of-pattern-notes.md). The import uses that port too, so a message goes where the stock firmware sends the notes of the
//! trig keys. The SysEx channel of the upload protocol (`transport.rs`) is a different matter: it answers a host on USB cable 0 and uses port 2.
//!
//! UI task only: the firmware's sender takes the MIDI TX mutex and spins while the TX ring is full, which an interrupt must not do.
use crate::platform::PLATFORM;
use dkrt_abi::platform::Platform;
use dkrt_sdk::{E_CONTRACT, OK};

/// The port the firmware's channel message senders use: the configured output.
const CONFIGURED_OUTPUT: u32 = 1;

/// Send `msg` through `p` when it is one channel voice message: 1 to 3 bytes, the first a status byte 0x80 to 0xEF. Else `E_CONTRACT`; nothing is sent.
pub(crate) unsafe fn send_with<P: Platform>(p: &P, msg: &[u8]) -> i32 {
    match msg.first() {
        Some(0x80..=0xef) if msg.len() <= 3 => {
            p.midi_send(CONFIGURED_OUTPUT, msg);
            OK
        }
        _ => E_CONTRACT,
    }
}

/// `dk_midi_send(const u8 *msg, u32 len)`, an import of the modules (sdk/sdk.toml).
pub(crate) unsafe extern "C" fn dk_midi_send(msg: *const u8, len: u32) -> i32 {
    if msg.is_null() || len > 3 {
        return E_CONTRACT;
    }
    send_with(&PLATFORM, core::slice::from_raw_parts(msg, len as usize))
}

#[cfg(test)]
mod tests;
