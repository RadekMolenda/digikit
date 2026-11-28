// The site's system package (`digikit/system.dksp`): the file the site ships under modules/ (scripts/gen-modules.mjs links it from the committed objects,
// the bytes desktop Workbench installs), checked against its entry in modules/index.json and by patchkit.wasm (`SystemPackageKit`). The Firmware page
// installs it after a flash that leaves the runtime on the device; Transfer installs it for core-only recovery.
import type { SystemPackage } from '@digi/workbench-core/runtime/activate-system-package.ts';
import {
  SystemPackageKit,
  systemPackageOf,
  type SystemPackageKitLike,
} from '@digi/workbench-core/runtime/system-package-kit.ts';
import type { WasmSource } from '@digi/workbench-core/wasm-source.ts';
import type { Fetchers } from './web-library';

interface ShippedSystem {
  file: string;
  size: number;
  sha256: string;
}

const hexOf = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

/** The `system` entry of modules/index.json; a site built without one has no package to install. */
export function parseSystem(text: string): ShippedSystem {
  const s = (JSON.parse(text) as { system?: ShippedSystem }).system;
  if (!s?.file || !s.sha256)
    throw new Error('This site ships no system package. Reload the page to get the current files.');
  return s;
}

/**
 * The package source: one fetch and check, kept; a failed one is tried again at the next call. `fetchers` read the site's modules folder, `wasm`
 * gives patchkit.wasm; `createKit` makes the kit from its bytes (a test gives a stub).
 */
export function webSystemPackage(
  fetchers: Fetchers,
  wasm: WasmSource,
  createKit: (bytes: ArrayBuffer) => Promise<SystemPackageKitLike> = SystemPackageKit.create,
): () => Promise<SystemPackage> {
  let pkg: Promise<SystemPackage> | undefined;
  const load = async (): Promise<SystemPackage> => {
    const entry = parseSystem(await fetchers.text('index.json'));
    const [bytes, kit] = await Promise.all([
      fetchers.bytes(entry.file),
      wasm.bytes('patchkit.wasm').then((b) => createKit(b)),
    ]);
    const digest = hexOf(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)));
    if (bytes.length !== entry.size || digest !== entry.sha256)
      throw new Error(`${entry.file} does not match modules/index.json: reload the page to get the current files`);
    return systemPackageOf(kit, bytes);
  };
  return () => {
    pkg ??= load().catch((e) => {
      pkg = undefined;
      throw e;
    });
    return pkg;
  };
}
