/* digikit/midiout: the notes of a playing pattern on the MIDI output (finding 160). The trig callback of core/dsp-link runs in the block interrupt (1500 Hz)
 * when a block's trig or release mask is nonzero and queues the masks; a UI-task timer sends them with `dk_midi_send` (never from the interrupt): channel = track + 1,
 * a fixed note and velocity (midiout_logic.h). Without the masks on the device (the Digitone II) `init` fails with DK_E_MISSING and the module does not load. */
#include <dk/core/module.h>
#include <dk/core/log.h>
#include <dk/platform/dsp_link.h>
#include <dk/platform/midi.h>
#include <dk/platform/ui.h>

#include "midiout_logic.h"

/* the smallest period dk_ui_tick takes (0 stops); the UI loop runs about every 8 ms, so a drain is that late at best */
#define DRAIN_PERIOD_MS 1u

static mo_state st;
static dk_dsp_link *dsp;
static dk_ui *ui;

static void on_trig(uint32_t trig, uint32_t release)
{
    mo_push(&st, trig, release);
}

static void send(void *arg, const uint8_t *msg, uint32_t len)
{
    (void)arg;
    (void)dk_midi_send(msg, len);
}

static void drain(void *arg)
{
    (void)arg;
    mo_drain(&st, send, 0);
}

static int32_t init(dk_module_ctx *ctx)
{
    int32_t r = dk_dsp_link_open(ctx, &dsp);
    if (r == DK_OK)
        r = dk_ui_open(ctx, &ui);
    if (r != DK_OK)
        return r;
    mo_init(&st);
    r = dk_dsp_link_set_trig_tick(dsp, (uint8_t *)on_trig);
    if (r != DK_OK) {
        dk_log(DK_LOG_INFO, "midiout: no trig masks on this device", (uint32_t)r);
        return r;
    }
    r = dk_ui_tick(ui, drain, 0, DRAIN_PERIOD_MS);
    if (r != DK_OK) {
        dk_dsp_link_set_trig_tick(dsp, 0);
        return r;
    }
    dk_log(DK_LOG_INFO, "midiout ready", 0);
    return DK_OK;
}

static void fini(dk_module_ctx *ctx)
{
    (void)ctx;
    if (dsp)
        dk_dsp_link_set_trig_tick(dsp, 0);
    if (ui)
        dk_ui_tick(ui, drain, 0, 0);
    mo_drain(&st, send, 0);
    mo_flush(&st, send, 0);
}

const dk_module_def dk_module = {.init = init, .fini = fini};
