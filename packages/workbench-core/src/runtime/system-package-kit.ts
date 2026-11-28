// The system package where the app has no native patchkit (the site): the package file comes from the app (the site ships
// `modules/system.dksp`, which apps/web/scripts/gen-modules.mjs links from the committed objects with `patchkit syspkg build`, the bytes the
// desktop builds), and patchkit.wasm checks it against its resident ABI (`pk_syspkg_check`) and plans the install (`pk_syspkg_plan`): the
// Rust rules of the command line and the desktop, with no TypeScript copy.
// Written without TS-only runtime syntax so node can import it for the tests.
import type { SystemPackage, SystemPackageAction, SystemPackagePlanInput } from './activate-system-package.ts';

interface Exports {
  memory: WebAssembly.Memory;
  pk_alloc(n: number): number;
  pk_free(p: number, n: number): void;
  pk_syspkg_check(p: number, n: number): number;
  pk_syspkg_plan(repair: number, moduleSupport: number, verified: number): number;
  pk_plan_ptr(): number;
  pk_plan_len(): number;
  pk_err_ptr(): number;
  pk_err_len(): number;
}

/** What `pk_syspkg_check` reads from a package file. */
export interface SystemPackageInfo {
  /** The packed runtime version the package is for. */
  runtime: number;
  /** The resident table version it needs. */
  table: [number, number];
  bytes: number;
}

/** What the apps use of the kit; a test gives a stub of it where real wasm is not needed. */
export type SystemPackageKitLike = Pick<SystemPackageKit, 'check' | 'plan'>;

/** The text of a recovery refusal (`pk_syspkg_plan` 2): the same advice as the desktop's planner. */
export const RECOVERY_REQUIRED =
  'The verified system package needs a retry. Choose Transfer → Modules → Install system package.';

/** One instance of patchkit.wasm (no bundle: both calls read only what they are given). */
export class SystemPackageKit {
  private x: Exports;
  private constructor(x: Exports) {
    this.x = x;
  }
  static async create(wasm: BufferSource): Promise<SystemPackageKit> {
    const { instance } = await WebAssembly.instantiate(wasm, {});
    return new SystemPackageKit(instance.exports as unknown as Exports);
  }

  private text(ptr: number, len: number): string {
    return new TextDecoder().decode(new Uint8Array(this.x.memory.buffer.slice(ptr, ptr + len)));
  }
  private plan_(): string {
    return this.text(this.x.pk_plan_ptr(), this.x.pk_plan_len());
  }
  private err(): string {
    return this.text(this.x.pk_err_ptr(), this.x.pk_err_len());
  }

  /** The facts of a package file; throws the reason this build would refuse it (another resident table, a damaged body). */
  check(bytes: Uint8Array): SystemPackageInfo {
    const p = this.x.pk_alloc(bytes.length);
    try {
      new Uint8Array(this.x.memory.buffer, p, bytes.length).set(bytes);
      if (this.x.pk_syspkg_check(p, bytes.length) !== 0) throw new Error(this.err());
      return JSON.parse(this.plan_()) as SystemPackageInfo;
    } finally {
      this.x.pk_free(p, bytes.length);
    }
  }

  /** The install order for the observed facts; throws when the target is already healthy or needs an explicit recovery. */
  plan({ repair, moduleSupport, verifiedPackageOnCard }: SystemPackagePlanInput): SystemPackageAction[] {
    const r = this.x.pk_syspkg_plan(repair ? 1 : 0, moduleSupport ? 1 : 0, verifiedPackageOnCard ? 1 : 0);
    if (r === 2) throw new Error(RECOVERY_REQUIRED);
    if (r !== 0) throw new Error(this.err());
    return JSON.parse(this.plan_()) as SystemPackageAction[];
  }
}

/** The package of these bytes, checked by the kit; the plan is the kit's. */
export function systemPackageOf(kit: SystemPackageKitLike, bytes: Uint8Array): SystemPackage {
  let info: SystemPackageInfo;
  try {
    info = kit.check(bytes);
  } catch (e) {
    throw new Error(`The system package of this site is not usable: ${e instanceof Error ? e.message : String(e)}`, {
      cause: e,
    });
  }
  return { runtime: info.runtime, bytes, plan: async (input) => kit.plan(input) };
}
