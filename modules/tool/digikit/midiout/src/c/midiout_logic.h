/* digikit/midiout: the pure logic. A single-producer single-consumer ring of (trig, release) masks, filled in the block interrupt, and the state machine that
 * turns the masks into channel voice messages in the UI task. No SDK calls: the host tests build this file alone. */
#ifndef MIDIOUT_LOGIC_H
#define MIDIOUT_LOGIC_H
#include <stdint.h>

/* the one place of the note, velocity and channel mapping (note and velocity from the track are open, finding 160) */
#define MO_TRACKS 16u
#define MO_NOTE 60u
#define MO_VELOCITY 100u
#define MO_RING 64u /* a power of two */

typedef struct {
    uint32_t trig, release;
} mo_event;

typedef struct {
    mo_event ring[MO_RING];
    volatile uint32_t head; /* written by the producer (interrupt) */
    volatile uint32_t tail; /* written by the consumer (UI task) */
    volatile uint32_t drops;
    uint32_t sounding; /* bit t: the note of track t is on; consumer only */
} mo_state;

/* Sends one message (1 to 3 bytes). */
typedef void (*mo_send_fn)(void *arg, const uint8_t *msg, uint32_t len);

void mo_init(mo_state *s);
/* Producer: 1 when queued, 0 when the ring was full (counted in `drops`). Interrupt safe: no calls. */
int mo_push(mo_state *s, uint32_t trig, uint32_t release);
/* Consumer: every queued event, releases before trigs; returns the events taken. */
uint32_t mo_drain(mo_state *s, mo_send_fn send, void *arg);
/* Consumer: a note-off for every sounding note (fini). */
void mo_flush(mo_state *s, mo_send_fn send, void *arg);

#endif
