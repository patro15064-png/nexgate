# NexGate v2.0 Master Roadmap Tracker

> Sequential Gated Execution: Only **ONE** milestone may be `IN_PROGRESS` at any time. `LOCKED` milestones remain untouched until 100% of the active milestone's Gate Acceptance Criteria pass both `npm test` + `npx tsc --noEmit` and live Chrome Browser Subagent verification.

## Milestone Tracker

| ID | Milestone | Status | Unit Tests | Browser | Dependency |
| --- | --- | --- | --- | --- | --- |
| M0 | Baseline Canvas, 26 74xx ICs, Basic Analyzer & BYOK AI | DONE | Passed | Verified | Baseline |
| M1 | Event-Driven 4-State Engine & Race Hardening | DONE | Passed | Verified | M0 |
| M2 | Multi-Bit Buses, Wire Bundles & Bit Splitters | LOCKED | Pending | Pending | Requires M1 |
| M3 | Hierarchical Subcircuits (Custom ICs) | LOCKED | Pending | Pending | Requires M2 |
| M4 | RAM / ROM Memory Blocks & Interactive Hex Editor | LOCKED | Pending | Pending | Requires M3 |
| M5 | Test Vectors, Auto-Grading & Cloudflare Worker Share | LOCKED | Pending | Pending | Requires M4 |
| M6 | Structural Verilog & VHDL Export (FPGA Bridge) | LOCKED | Pending | Pending | Requires M5 |
| M7 | Rich I/O Peripherals, FSM Synth & Delta Step-Debugger | LOCKED | Pending | Pending | Requires M6 |
| M8 | Logisim `.circ` Importer, Full 74xx/4000 ICs & Multiplayer | LOCKED | Pending | Pending | Requires M7 |
| M9 | Single-Screen Cockpit Polish, Cmd+K & Showcase Suite | LOCKED | Pending | Pending | Requires M8 |
| M10 | Final Comprehensive `README.md` & Documentation | LOCKED | Pending | Pending | Requires M9 |

---

## M1 — Event-Driven 4-State Engine & Race Hardening (`DONE`)

### Gate 1 Acceptance Criteria
- [x] `500+` active gates simulate at `1 kHz` while UI maintains `60 FPS` (`< 16.6ms` frame budget), verified with 520 gates and 33 half-cycles.
- [x] Odd-inverter ring oscillator triggers the 64-step runaway guard and identifies the offending nodes and wires for UI highlighting.
- [x] Cross-coupled NAND SR latch and edge-triggered D/JK flip-flops pass deterministic timing & race unit tests.
- [x] `100%` of existing `26` `74xx` ICs pass regression truth-table tests.

### M1 Verification Record
- `npm run verify`: TypeScript, all 41 tests, and production build passed.
- Browser: loaded the Full Adder lab preset, ran it, and observed `SUM=0` / `COUT=1` for `A=1`, `B=0`, `Cin=1`; local browser console was clean after excluding Cloudflare RUM from the development server.
- Oscillation tests cover both single-tick and batched-runner paths, including exact loop node/wire IDs; the toolbar exposes the amber alert and loop focus action.

---

## M0 Baseline Summary (Completed v1.0 Phases 0–12)
- **Landing & Canvas**: `PredictiveArcCanvas`, 20px grid pan/zoom canvas, orthogonal wire routing, viewport culling, `<40%` LOD rendering, React `ErrorBoundary`, and 15s IndexedDB crash recovery.
- **Engine & 74xx Library**: 4-state (`0/1/Z/X`) simulator (`src/engine/simulator.ts`), `MinHeapEventQueue` & `FlatPinBuffer` (`src/engine/simWorkerCore.ts`), Web Worker client, 26 `74xx` TTL DIP ICs (`src/data/icCatalog.ts`), `timingSpecs.ts`, `timingCheck.ts`, `netResolver.ts`.
- **Instruments, AI & Exports**: 8-Channel Logic Analyzer, Quine-McCluskey Logic Converter, ROM/LUT editor, Stuck-At pin faults, Headless Testbench modal, BYOK AI Agent, 7 workspace layouts, `Ctrl/Cmd+K` Command Palette, CircuiTikZ / Verilog / VCD exports, and offline PWA guard.
