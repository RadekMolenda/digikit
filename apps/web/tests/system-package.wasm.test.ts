// The system package the site ships (scripts/gen-modules.mjs `shipSystemPackage`) is the companion `patchkit flash --save` writes for the same
// stock image, byte for byte, and patchkit.wasm (`pk_syspkg_check`) reads it as the runtime that `pk_prepare` patches in: the Firmware page's
// runtime check after a flash holds for the site's file. The install planner answers through the wasm (`pk_syspkg_plan`; its table is tested in
// Rust). Runs on the first stock image present; skips when the wasm, every stock image or the CLI is absent.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { fmtVersion } from '@digi/dk-session';
import { PatchKit } from '@digi/workbench-core/patch/patchkit-core.ts';
import { RECOVERY_REQUIRED, SystemPackageKit } from '@digi/workbench-core/runtime/system-package-kit.ts';
import { buildModuleData, shipSystemPackage } from '../scripts/gen-modules.mjs';
import { images, py, readBytes, wasmPath, workDir } from './support/patchkit-env.ts';

const stock = Object.entries(images).find(([, path]) => existsSync(path));
const need = existsSync(wasmPath) && stock !== undefined;

test.skipIf(!need)(
  "the site's package is the CLI's companion and carries the runtime the site patches in",
  async () => {
    const [device, stockPath] = stock!;
    const work = workDir('syspkg-site-');
    const entry = shipSystemPackage(work, undefined, join(work, 'scratch'));
    const site = new Uint8Array(readFileSync(join(work, entry.file)));
    assert.equal(entry.size, site.length);

    const saved = join(work, `${device}.syx`);
    py('tools.patchkit.patchkit', 'flash', stockPath, '--dry-run', '--save', saved);
    const companion = readFileSync(join(work, `${device}.dksp`));
    assert.equal(Buffer.compare(Buffer.from(site), companion), 0, 'the site ships the companion of a site patch');

    const kit = await SystemPackageKit.create(readBytes(wasmPath));
    const info = kit.check(site);
    assert.equal(info.bytes, site.length);
    // the firmware part of the site bundle (core modules only: their objects are committed, no toolchain is needed)
    const { bundle } = buildModuleData(undefined, undefined, { firmwareOnly: true });
    const patch = await PatchKit.create(readBytes(wasmPath), JSON.stringify(bundle));
    const prepared = patch.prepare(new Uint8Array(readFileSync(stockPath)), false);
    assert.equal(fmtVersion(info.runtime), prepared.runtime);

    const damaged = site.slice();
    damaged[damaged.length - 1]! ^= 1;
    assert.throws(() => kit.check(damaged), /checksum/);
  },
  600_000,
);

test.skipIf(!existsSync(wasmPath))('the wasm planner gives the install order and its refusals', async () => {
  const kit = await SystemPackageKit.create(readBytes(wasmPath));
  assert.deepEqual(kit.plan({ repair: false, moduleSupport: true, verifiedPackageOnCard: false }), [
    'put',
    'verify',
    'restart',
    'wait_for_boot',
    'confirm_support',
  ]);
  assert.deepEqual(kit.plan({ repair: true, moduleSupport: false, verifiedPackageOnCard: true }), [
    'retry',
    'restart',
    'confirm_support',
  ]);
  assert.throws(() => kit.plan({ repair: true, moduleSupport: true, verifiedPackageOnCard: false }), /already has/);
  assert.throws(
    () => kit.plan({ repair: false, moduleSupport: false, verifiedPackageOnCard: true }),
    (e: Error) => e.message === RECOVERY_REQUIRED,
  );
});
