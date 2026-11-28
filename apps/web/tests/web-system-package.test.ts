// The site's system package source (src/transfer/web-system-package.ts) over fake fetchers and a stub kit: no wasm is run.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'vitest';
import { webSystemPackage } from '../src/transfer/web-system-package.ts';
import type { SystemPackageKitLike } from '@digi/workbench-core/runtime/system-package-kit.ts';
import { memoryWasmSource } from '@digi/workbench-core/wasm-source.ts';

const PKG = new Uint8Array([1, 2, 3, 4]);
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

function site(files: Record<string, Uint8Array | string>) {
  const asked: string[] = [];
  const get = (path: string) => {
    asked.push(path);
    const f = files[path];
    if (f === undefined) throw new Error(`${path}: 404`);
    return f;
  };
  return {
    asked,
    fetchers: {
      bytes: async (path: string) => get(path) as Uint8Array,
      text: async (path: string) => get(path) as string,
    },
  };
}

const index = (system: unknown) => JSON.stringify({ modules: [], system });
const kit = (): SystemPackageKitLike & { planned: unknown[] } => {
  const planned: unknown[] = [];
  return {
    planned,
    check: (bytes) => ({ runtime: 0x0a0b0c, table: [1, 0], bytes: bytes.length }),
    plan: (input) => {
      planned.push(input);
      return ['put', 'verify'];
    },
  };
};
const wasm = () => memoryWasmSource({ 'patchkit.wasm': new Uint8Array([0]) });

test('the shipped package is read once, checked against the index and planned by the kit', async () => {
  const s = site({
    'index.json': index({ file: 'system.dksp', size: PKG.length, sha256: sha(PKG) }),
    'system.dksp': PKG,
  });
  const k = kit();
  const source = webSystemPackage(s.fetchers, wasm(), async () => k);
  const pkg = await source();
  assert.equal(pkg.runtime, 0x0a0b0c);
  assert.deepEqual([...pkg.bytes], [...PKG]);
  const input = { repair: true, moduleSupport: false, verifiedPackageOnCard: false };
  assert.deepEqual(await pkg.plan(input), ['put', 'verify']);
  assert.deepEqual(k.planned, [input]);
  assert.equal(await source(), pkg, 'kept after the first read');
  assert.deepEqual(s.asked, ['index.json', 'system.dksp']);
});

test('a file that differs from the index is refused, and the next call reads again', async () => {
  const files: Record<string, Uint8Array | string> = {
    'index.json': index({ file: 'system.dksp', size: PKG.length, sha256: sha(new Uint8Array([9])) }),
    'system.dksp': PKG,
  };
  const s = site(files);
  const source = webSystemPackage(s.fetchers, wasm(), async () => kit());
  await assert.rejects(source(), /system\.dksp does not match modules\/index\.json/);
  files['index.json'] = index({ file: 'system.dksp', size: PKG.length, sha256: sha(PKG) });
  assert.equal((await source()).runtime, 0x0a0b0c);
});

test('a site without a package and a package the kit refuses say so', async () => {
  const none = webSystemPackage(site({ 'index.json': index(undefined) }).fetchers, wasm(), async () => kit());
  await assert.rejects(none(), /ships no system package/);
  const s = site({
    'index.json': index({ file: 'system.dksp', size: PKG.length, sha256: sha(PKG) }),
    'system.dksp': PKG,
  });
  const refusing: SystemPackageKitLike = {
    check: () => {
      throw new Error('system package requires resident table 2.0, this build provides 1.4');
    },
    plan: () => [],
  };
  const bad = webSystemPackage(s.fetchers, wasm(), async () => refusing);
  await assert.rejects(bad(), /not usable: system package requires resident table 2\.0/);
});
