# NexGate v2.0 Master Roadmap Tracker

> Sequential Gated Execution: Only **ONE** milestone may be `IN_PROGRESS` at any time. `LOCKED` milestones remain untouched until 100% of the active milestone's Gate Acceptance Criteria pass both `npm test` + `npx tsc --noEmit` and live Chrome Browser Subagent verification.

## Milestone Tracker

| ID | Milestone | Status | Unit Tests | Browser | Dependency |
| --- | --- | --- | --- | --- | --- |
| M0 | Baseline Canvas, 26 74xx ICs, Basic Analyzer & BYOK AI | DONE | Passed | Verified | Baseline |
| M1 | Event-Driven 4-State Engine & Race Hardening | DONE | Passed | Verified | M0 |
| M2 | Multi-Bit Buses, Wire Bundles & Bit Splitters | DONE | Passed | Verified | Requires M1 |
| M3 | Hierarchical Subcircuits (Custom ICs) | DONE | Passed | Verified | Requires M2 |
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

## M2 — Multi-Bit Buses, Wire Bundles & Bit Splitters (`DONE`)

### Gate 2 Acceptance Criteria
- [x] Bus pins explicitly declare the existing 4-bit width; saved pre-metadata BUS4 circuits remain compatible and scalar inputs do not consume bus tuples.
- [x] `BUS_COMBINE4` and `BUS_SPLIT4` preserve bit order and each `0`, `1`, `Z`, and `X` value through both the event-driven and batched simulator paths.
- [x] Bus tuples reach `BUS_SPLIT4` and `HEX_DISP4`; output bus state is available to the UI and bus wires render visibly as bundles.
- [x] The 4-bit adder lab preset demonstrates combine → bundle → split/display without changing its expected sum or carry.
- [x] Focused unit tests, `npm run verify`, and live-browser verification pass with no console errors.

### M2 Verification Record
- `npm run verify`: TypeScript, all 46 tests, and production build passed.
- Browser: loaded and ran the 4-bit adder preset; combiner/splitter displayed `1000`, LED outputs were `L3=1` and `L2..L0=0`, HEX displayed `8` / `DEC: 8`, and carry was `0`.
- Browser console: zero errors. The two bus bundle wires rendered at `3px` width.

### M2 Scope
The current public component contract is 4-bit (`BUS_COMBINE4`, `BUS_SPLIT4`, `HEX_DISP4`, and `LogicValue[4]`). This milestone hardens and demonstrates that contract; arbitrary-width buses are not included.

---

## M3 — Hierarchical Subcircuits (Custom ICs) (`DONE`)

### Gate 3 Acceptance Criteria
- [x] Packing a connected selection creates a reusable shell with valid input/output ports and preserves external fanout; unpacking restores equivalent topology and behavior.
- [x] Custom ports preserve scalar four-state values and the existing 4-bit bus width; internal sequential state persists across simulation ticks and pack/unpack.
- [x] Nested custom ICs simulate and survive save/import through the engine's maximum depth of 8; over-depth or aggregate-oversized hierarchies are rejected safely.
- [x] Circuit import validates subcircuit node/pin/port references and rejects malformed or duplicate port mappings.
- [x] Focused tests, `npm run verify`, and browser pack/run/unpack verification pass without console errors.

### M3 Scope
Subcircuit nesting is bounded at 8 levels, matching the simulator guard. Hierarchies retain the existing per-definition caps and the top-level circuit resource limits; no unbounded custom-IC expansion is allowed.

### M3 Verification Record
- `npm run verify`: TypeScript, all 52 tests, and production build passed. Vite reported only its existing large-chunk advisory.
- Browser: packed `SUM_BUS` and `SUM_SPLIT` from the 4-bit adder preset, ran it (`L3=1`, HEX `8` / `DEC: 8`), and unpacked it back to the original 11 nodes / 22 wires.
- Browser console: zero errors during pack, run, and unpack.

---

## M0 Baseline Summary (Completed v1.0 Phases 0–12)
- **Landing & Canvas**: `PredictiveArcCanvas`, 20px grid pan/zoom canvas, orthogonal wire routing, viewport culling, `<40%` LOD rendering, React `ErrorBoundary`, and 15s IndexedDB crash recovery.
- **Engine & 74xx Library**: 4-state (`0/1/Z/X`) simulator (`src/engine/simulator.ts`), `MinHeapEventQueue` & `FlatPinBuffer` (`src/engine/simWorkerCore.ts`), Web Worker client, 26 `74xx` TTL DIP ICs (`src/data/icCatalog.ts`), `timingSpecs.ts`, `timingCheck.ts`, `netResolver.ts`.
- **Instruments, AI & Exports**: 8-Channel Logic Analyzer, Quine-McCluskey Logic Converter, ROM/LUT editor, Stuck-At pin faults, Headless Testbench modal, BYOK AI Agent, 7 workspace layouts, `Ctrl/Cmd+K` Command Palette, CircuiTikZ / Verilog / VCD exports, and offline PWA guard.
