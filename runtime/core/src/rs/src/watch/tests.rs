//! The heartbeat watch over the replies one poll reads (`on_reply`), a second of blocks apart: a running DSP whose reply carries no diagnostic block
//! for a while is not stopped; a frozen record, with or without the block, is.
use super::*;

const SECOND: u32 = 1500;

fn block(hb: u32) -> [u32; DIAG_WORDS] {
    let mut b = [0u32; DIAG_WORDS];
    b[0] = DIAG_MAGIC | (DIAG_WORDS as u32) << 16;
    b[DIAG_HEARTBEAT] = hb;
    b
}

/// A watch that has seen the DSP beat twice (block counter at 2 s), with the stop flag clear.
unsafe fn alive() -> Watch {
    write_volatile(addr_of_mut!(DKRT_DSP_STOPPED), 0);
    let mut w = WATCH_INIT;
    w.present = true;
    on_reply(&mut w, 0, Diag::Words(DIAG_WORDS), &block(100));
    on_reply(
        &mut w,
        SECOND,
        Diag::Words(DIAG_WORDS),
        &block(100 + SECOND),
    );
    assert!(w.seen_alive && !dsp_stopped());
    w
}

#[test]
fn the_watch_tells_a_running_dsp_without_its_block_from_a_stopped_one() {
    unsafe {
        let none = [0u32; DIAG_WORDS];

        // the block is missing for 30 s while the record's first word (the DSP's cycle count) moves, then it is back: never a stop
        let mut w = alive();
        let mut t = 2 * SECOND;
        while t < 32 * SECOND {
            on_reply(&mut w, t, Diag::Bare(0x1000 + t), &none);
            t += SECOND;
        }
        assert!(
            !dsp_stopped(),
            "a moving record without the block is a running DSP"
        );
        on_reply(&mut w, t, Diag::Words(DIAG_WORDS), &block(100 + t));
        assert!(!dsp_stopped());

        // the block is missing and the record stays the same: a stop after STALL_BLOCKS
        let mut w = alive();
        let mut t = 2 * SECOND;
        while t <= 2 * SECOND + STALL_BLOCKS + SECOND {
            on_reply(&mut w, t, Diag::Bare(0x1234), &none);
            t += SECOND;
        }
        assert!(
            dsp_stopped(),
            "a frozen record without the block is a stopped DSP"
        );

        // the block stays with a heartbeat that does not move (a DSP halted after its tail): a stop, as before
        let mut w = alive();
        let mut t = 2 * SECOND;
        while t <= 2 * SECOND + STALL_BLOCKS + SECOND {
            on_reply(&mut w, t, Diag::Words(DIAG_WORDS), &block(100 + SECOND));
            t += SECOND;
        }
        assert!(dsp_stopped(), "a frozen heartbeat is a stopped DSP");
        write_volatile(addr_of_mut!(DKRT_DSP_STOPPED), 0);
    }
}
