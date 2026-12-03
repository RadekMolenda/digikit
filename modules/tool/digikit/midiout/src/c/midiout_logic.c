#include "midiout_logic.h"

void mo_init(mo_state *s)
{
    s->head = s->tail = s->drops = 0;
    s->sounding = 0;
}

int mo_push(mo_state *s, uint32_t trig, uint32_t release)
{
    uint32_t h = s->head;
    if (h - s->tail >= MO_RING) {
        s->drops++;
        return 0;
    }
    s->ring[h & (MO_RING - 1u)].trig = trig;
    s->ring[h & (MO_RING - 1u)].release = release;
    s->head = h + 1u;
    return 1;
}

static void note_off(mo_state *s, uint32_t t, mo_send_fn send, void *arg)
{
    uint8_t m[3] = {(uint8_t)(0x80u | t), (uint8_t)MO_NOTE, 0};
    s->sounding &= ~(1u << t);
    send(arg, m, 3);
}

static void note_on(mo_state *s, uint32_t t, mo_send_fn send, void *arg)
{
    uint8_t m[3] = {(uint8_t)(0x90u | t), (uint8_t)MO_NOTE, (uint8_t)MO_VELOCITY};
    s->sounding |= 1u << t;
    send(arg, m, 3);
}

uint32_t mo_drain(mo_state *s, mo_send_fn send, void *arg)
{
    uint32_t n = 0;
    while (s->tail != s->head) {
        mo_event e = s->ring[s->tail & (MO_RING - 1u)];
        s->tail++;
        n++;
        for (uint32_t t = 0; t < MO_TRACKS; t++)
            if (((e.release >> t) & 1u) && ((s->sounding >> t) & 1u))
                note_off(s, t, send, arg);
        for (uint32_t t = 0; t < MO_TRACKS; t++)
            if ((e.trig >> t) & 1u) {
                if ((s->sounding >> t) & 1u)
                    note_off(s, t, send, arg);
                note_on(s, t, send, arg);
            }
    }
    return n;
}

void mo_flush(mo_state *s, mo_send_fn send, void *arg)
{
    for (uint32_t t = 0; t < MO_TRACKS; t++)
        if ((s->sounding >> t) & 1u)
            note_off(s, t, send, arg);
}
