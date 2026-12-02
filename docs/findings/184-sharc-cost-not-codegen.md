# SHARC DSP cost: what the per-instruction cost is not (2026-12-02)

**[D] [C]** DT2 OS 1.17, `dt2-sample-trig`. Counts are DSP-thread host
instructions per audio second from `tools/devtools/sharc_cells.py` unless
noted. Nothing here is second-agent verified against image bytes. Updates
[finding 68](68-sharc-runtime-performance.md) and
[aot-mask-free](../design/aot-mask-free.md).

## Result

Within the current runtime (V{b,m} register file, `Mem` with 64 KiB pages and
per-byte present/dirty bitmaps, `Engine::step` dispatch, trap/rollback
protocol), neither code generation nor removable bookkeeping is the main
cost. Three independent generators converge at about 46 to 68 host
instructions per SHARC instruction in situ, and every bookkeeping ablation
stays above 0.95 of baseline.

**[O]** Whether the runtime's state design itself is the cost. Evidence for:
the same Cranelift translation costs 25 to 33 host insns per SHARC insn
isolated with plain state, and 60 to 68 inside the engine; the fast tier runs
about 10 per insn on loops by bypassing most of that machinery. A standalone
lean-core replay test is proposed to settle it. Not attributed line by line
yet.

## Baseline

| Item | Value |
| --- | --- |
| Plain core, host insns per audio s | 25.5 to 25.8 G |
| Time split (xctrace samples) | AOT generated code 70.7%, interpreter 9%, `Engine::step` 6 to 7% (2.17M block entries/s), fast tier 3.8% |
| AOT host insns per SHARC insn, in situ | about 46 to 63 |

**[C]** The October figure of 89 to 103 host insns per SHARC insn for AOT is
superseded by 46 to 63 in situ.

## Ruled out (ratio B/A of host insns, below 1 is better)

| Idea | Result | Note |
| --- | --- | --- |
| Dead ASTATX flag elision in rsgen | 0.982 | Liveness 81.8% weighted dead, after a second-agent check that corrected compare ops reading CACC; sticky updates keep AV/MV live |
| Runtime store fast path | 0.9976 | |
| AOT generated from the as-loaded patched image | about 1.6 to 2.3% of DSP time | Barred blocks are 17% of interpreted insns; 54% of interpreted insns sit in unchanged ranges (cause unsplit); the `0x1c06fe` pending-transfer bail is 8% |
| Hand-written Rust interpreter (26 of 60 forms) | 0.999 to 1.002 | 977 to about 185-210 host insns per insn in isolation, but conversion from the V{b,m} register file and the `Engine::step` loop dominate interpreted cost |
| Cranelift translation of hand-written semantics | tier B/A 1.12 (stop rule) | 25 to 33 host insns per insn isolated; in situ 67.9 against AOT 63.1 on the same entries, against the PGO host |
| No undo log | 1.000 | |
| No code-watch | 0.995 | |
| Normal-word test once | 0.962 | |
| Bookkeeping ablations combined | 0.957 | Valid ceiling |

The no-dirty-test variant is invalid: the dirty test gates the fast store
path, and skipping it loses first-time stores (6 s runs hung).

## Operational

- PGO profiles had gone stale, so `verify_build cores --pgo` silently fell
  back to plain cores for the workbench. Retrained 2026-12-02: dn2 `d7f6ae48`,
  dt2 `c5680427`, both `2b0e7a66`. The DT2 PGO core is 0.899 of plain, exact.
- Runtime patch set against stock: 23.21 G against 21.13 G (1.098). About
  17M insns/s move from AOT into fast-tier fallback roots at about 2.5 times
  the cost.

## Open items

- Line-level attribution of AOT cost **[O]**.
- Narrower barring of patched blocks, up to about 10% **[O]**.
- `Engine::step` per-entry cost, 6 to 7% **[O]**.
- Normal-word test once, made sound, about 3.8% **[O]**.
- Pause emulation when hidden, stopped and silent **[O]**.
- Quiet-machine paired timing **[O]**.

## Spike branches (local only, not pushed)

`spike/sharc-dead-flags`, `spike/sharc-mem-fastpath`,
`spike/sharc-hand-interp`, `spike/sharc-cl-translate`, `spike/sharc-tier`,
`spike/sharc-cost-split`.
