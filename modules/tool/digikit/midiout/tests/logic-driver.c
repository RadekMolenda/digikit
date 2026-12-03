/* Host driver for the pure logic of digikit/midiout. Aborts on the first failed check. */
#undef NDEBUG
#include <assert.h>
#include <stdint.h>
#include <string.h>

#include "../src/c/midiout_logic.h"

typedef struct {
    uint8_t b[64][3];
    uint32_t n;
} log_t;

static void rec(void *arg, const uint8_t *m, uint32_t len)
{
    log_t *l = arg;
    assert(len == 3 && l->n < 64);
    memcpy(l->b[l->n++], m, 3);
}

static void is(const log_t *l, uint32_t i, uint8_t status, uint8_t vel)
{
    assert(l->b[i][0] == status && l->b[i][1] == 60 && l->b[i][2] == vel);
}

static void trig_then_release(void)
{
    mo_state s;
    log_t l = {0};
    mo_init(&s);
    mo_push(&s, 1, 0);
    assert(mo_drain(&s, rec, &l) == 1 && l.n == 1);
    is(&l, 0, 0x90, 100);
    mo_push(&s, 0, 1);
    mo_drain(&s, rec, &l);
    assert(l.n == 2);
    is(&l, 1, 0x80, 0);
}

static void two_tracks(void)
{
    mo_state s;
    log_t l = {0};
    mo_init(&s);
    mo_push(&s, 0x1 | 0x8000, 0);
    mo_drain(&s, rec, &l);
    assert(l.n == 2);
    is(&l, 0, 0x90, 100);
    is(&l, 1, 0x9f, 100);
}

static void retrig_while_sounding(void)
{
    mo_state s;
    log_t l = {0};
    mo_init(&s);
    mo_push(&s, 4, 0);
    mo_push(&s, 4, 0);
    mo_drain(&s, rec, &l);
    assert(l.n == 3);
    is(&l, 0, 0x92, 100);
    is(&l, 1, 0x82, 0);
    is(&l, 2, 0x92, 100);
}

static void release_of_silent_track(void)
{
    mo_state s;
    log_t l = {0};
    mo_init(&s);
    mo_push(&s, 0, 0xffff);
    mo_drain(&s, rec, &l);
    assert(l.n == 0);
}

static void release_before_trig_in_one_event(void)
{
    mo_state s;
    log_t l = {0};
    mo_init(&s);
    mo_push(&s, 1, 0);
    mo_push(&s, 1, 1); /* release of the old note and a new trig in one block */
    mo_drain(&s, rec, &l);
    assert(l.n == 3);
    is(&l, 1, 0x80, 0);
    is(&l, 2, 0x90, 100);
}

static void overflow_counts_drops(void)
{
    mo_state s;
    log_t l = {0};
    mo_init(&s);
    for (uint32_t i = 0; i < MO_RING; i++)
        assert(mo_push(&s, 0, 0x2) == 1);
    assert(mo_push(&s, 1, 0) == 0 && mo_push(&s, 1, 0) == 0);
    assert(s.drops == 2);
    assert(mo_drain(&s, rec, &l) == MO_RING);
    assert(mo_push(&s, 1, 0) == 1); /* room again, and the wrap works */
    for (uint32_t i = 0; i < 3 * MO_RING; i++) {
        mo_drain(&s, rec, &l);
        l.n = 0;
        assert(mo_push(&s, 0, 0));
    }
}

static void flush_ends_sounding_notes(void)
{
    mo_state s;
    log_t l = {0};
    mo_init(&s);
    mo_push(&s, 0x5, 0);
    mo_drain(&s, rec, &l);
    l.n = 0;
    mo_flush(&s, rec, &l);
    assert(l.n == 2);
    is(&l, 0, 0x80, 0);
    is(&l, 1, 0x82, 0);
    l.n = 0;
    mo_flush(&s, rec, &l);
    assert(l.n == 0);
}

int main(void)
{
    trig_then_release();
    two_tracks();
    retrig_while_sounding();
    release_of_silent_track();
    release_before_trig_in_one_event();
    overflow_counts_drops();
    flush_ends_sounding_notes();
    return 0;
}
