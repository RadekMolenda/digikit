use super::*;
use crate::fake_platform::FakePlatform;
use dkrt_abi::profiles;

fn send(f: &FakePlatform, msg: &[u8]) -> i32 {
    unsafe { send_with(f, msg) }
}

#[test]
fn a_channel_voice_message_goes_to_the_configured_output() {
    let f = FakePlatform::new(profiles::DT2);
    assert_eq!(send(&f, &[0x90, 60, 100]), OK);
    assert_eq!(send(&f, &[0x80, 60, 0]), OK);
    assert_eq!(send(&f, &[0xc5, 7]), OK, "a program change has two bytes");
    assert_eq!(send(&f, &[0xef, 0, 0x40]), OK);
    let sent = f.midi.borrow().clone();
    assert_eq!(sent.len(), 4);
    assert!(sent.iter().all(|(port, _)| *port == 1), "port 1 resolves to the output the settings name");
    assert_eq!(sent[0].1, [0x90, 60, 100]);
    assert_eq!(sent[2].1, [0xc5, 7]);
}

#[test]
fn a_message_that_is_not_channel_voice_is_refused_and_sends_nothing() {
    let f = FakePlatform::new(profiles::DT2);
    assert_eq!(send(&f, &[]), E_CONTRACT, "empty");
    assert_eq!(send(&f, &[0x90, 60, 100, 1]), E_CONTRACT, "four bytes");
    assert_eq!(send(&f, &[0x7f, 1, 2]), E_CONTRACT, "a data byte first");
    assert_eq!(send(&f, &[0xf0, 0x7d, 0xf7]), E_CONTRACT, "a system message");
    assert_eq!(send(&f, &[0xf8]), E_CONTRACT, "a realtime byte");
    assert!(f.midi.borrow().is_empty());
}

#[test]
fn the_import_refuses_a_null_pointer_and_a_long_length() {
    unsafe {
        assert_eq!(dk_midi_send(core::ptr::null(), 3), E_CONTRACT);
        assert_eq!(dk_midi_send([0x90u8, 1, 2].as_ptr(), 4), E_CONTRACT);
        assert_eq!(dk_midi_send([0x90u8, 1, 2].as_ptr(), 0), E_CONTRACT);
    }
}
