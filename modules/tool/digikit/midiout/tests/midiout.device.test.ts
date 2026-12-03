import { pollUntil } from '@digi/test-support';
import { expect } from 'vitest';
import { runtimeTests } from '@digi/regression/runtime/runtime-tests.ts';
import { installModule } from '@digi/regression/runtime/module-install.ts';
import { moduleArtifact } from '@digi/regression/runtime/module-artifact.ts';
import { expectRuntimeReady } from '@digi/regression/runtime/ready.ts';
import { rpc } from '@digi/regression/runtime/guest-access.ts';
import { REDRAW } from '@digi/regression/runtime/panel-waits.ts';

/**
 * digikit/midiout on the DT2 (finding 160): a pattern with trigs 1/5/9/13 on track 1 plays, and the notes of track 1 reach the MIDI output (`midi.out`, the DIN bytes the firmware sent) as
 * note-on and note-off pairs on channel 1. What the firmware shows and the host cannot: the trig and release masks of the block frame, the UI-task drain and the firmware's MIDI sender.
 * The ring and the message rules are in the host test (logic.test.ts).
 */
const MODULE = 'digikit/midiout';
const NOTE_ON = '903c64';
const NOTE_OFF = '803c00';

/** The bytes of `midi.out` as hex (the call returns and clears what the firmware sent since the last call). */
async function sent(rt: { session: Parameters<typeof rpc>[0] }): Promise<string> {
  const { hex } = await rpc<{ hex: string }>(rt.session, 'midi.out');
  return hex.replace(/[^0-9a-f]/gi, '').toLowerCase();
}

runtimeTests(
  'the notes of a playing pattern go out as note-on and note-off on channel 1',
  async (rt) => {
    const { session, dk } = rt;
    await expectRuntimeReady(session);
    await installModule(dk, MODULE, moduleArtifact(session.options.device, MODULE), { device: session.options.device, session });

    // a pattern with trigs 1, 5, 9 and 13 (the dt2-rec-play scenario)
    await rt.ui.tap('NO', { until: { ms: 300, why: REDRAW } });
    await rt.ui.tap('RECORD', { until: { ms: 200, why: REDRAW } });
    for (const n of [1, 5, 9, 13]) await rt.ui.tap(`TRIG ${n}`, { until: { ms: 200, why: REDRAW } });
    await rt.ui.tap('RECORD', { until: { ms: 200, why: REDRAW } });

    // the live trig keys of the recording are not the playing pattern: start from an empty output
    await sent(rt);
    await rt.ui.wait({ ms: 500, why: 'emulated time with the sequencer stopped' });
    expect(await sent(rt), 'nothing goes out before PLAY').toBe('');

    await rt.ui.tap('PLAY', { until: { ms: 100, why: REDRAW } });
    // the module sends 3-byte channel voice messages only, so the stream splits into triples
    let all = '';
    const channelOne = () => (all.match(/.{6}/g) ?? []).filter((m) => m.endsWith('3c64') || m.endsWith('3c00')).filter((m) => m[1] === '0');
    await pollUntil(
      rt.clock,
      async () => {
        all += await sent(rt);
        return channelOne().length;
      },
      (count) => count >= 4,
      { withinMs: 20_000, intervalMs: 250, message: 'two note-on and note-off pairs on channel 1' },
    );
    // channel 1 alternates note-on and note-off, starting with a note-on
    const ch1 = channelOne();
    expect(ch1.slice(0, 4), 'two pairs on channel 1').toEqual([NOTE_ON, NOTE_OFF, NOTE_ON, NOTE_OFF]);
    console.info('midiout bytes:', all);
    await session.expectNoFault('midiout');
  },
  { dsp: 'sharc', devices: ['dt2'] },
);
