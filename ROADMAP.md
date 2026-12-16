# NexGate v3.0 Master Roadmap Tracker

> Sequential Gated Execution: Only **ONE** milestone may be `IN_PROGRESS` at any time. `LOCKED` milestones remain untouched until 100% of the active milestone's Gate Acceptance Criteria pass both `npm test` + `npx tsc --noEmit` and live Chrome Browser Subagent verification.

## Milestone Tracker

| ID | Milestone | Status | Unit Tests | Browser | Dependency |
| --- | --- | --- | --- | --- | --- |
| M0 | Baseline Canvas, 26 74xx ICs, Basic Analyzer & BYOK AI | DONE | Passed | Verified | Baseline |
| M1 | Event-Driven 4-State Engine & Race Hardening | DONE | Passed | Verified | M0 |
| M2 | Multi-Bit Buses, Wire Bundles & Bit Splitters | DONE | Passed | Verified | Requires M1 |
| M3 | Hierarchical Subcircuits (Custom ICs) | DONE | Passed | Verified | Requires M2 |
| M4 | RAM / ROM Memory Blocks & Interactive Hex Editor | DONE | Passed | Verified | Requires M3 |
| M5 | Test Vectors, Auto-Grading & Cloudflare Worker Share | DONE | Passed | Verified | Requires M4 |
| M6 | Structural Verilog & VHDL Export (FPGA Bridge) | DONE | Passed | Verified | Requires M5 |
| M7 | Rich I/O Peripherals, FSM Synth & Delta Step-Debugger | DONE | Passed | Verified | Requires M6 |
| M8 | Logisim `.circ` Importer, Full 74xx/4000 ICs & Multiplayer | DONE | Passed | Verified | Requires M7 |
| M9 | Single-Screen Cockpit Polish, Cmd+K & Showcase Suite | DONE | Passed | Verified | Requires M8 |
| M10 | Final Comprehensive `README.md` & Documentation | DONE | Passed | Verified | Requires M9 |
| M11 | Crash-Proof MNA Analog Solver & Universal Component Library | IN_PROGRESS | Pending | Pending | Requires M10 |
| M12 | Full-Stack Copy, Metadata & AI Prompt Rebrand (Zero UI Change) | LOCKED | Pending | Pending | Requires M11 |
| M13 | Pre-Wired Universal Analog & Mixed-Signal Showcase Suite | LOCKED | Pending | Pending | Requires M12 |
| M14 | Final Release Documentation & `README.md` Sync | LOCKED | Pending | Pending | Requires M13 |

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

## M4 — RAM / ROM Memory Blocks & Interactive Hex Editor (`DONE`)

### Gate 4 Acceptance Criteria
- [x] ROM retains address-based read behavior for the supported 16x4, 32x4, 64x8, and 256x8 configurations.
- [x] Add configurable RAM with asynchronous reads and writes committed only on a rising `CLK` edge while active-high `WE` is asserted; data input/output use separate pins.
- [x] RAM writes preserve supported 4-state data; unknown address does not corrupt a word, and written data persists in simulation and saved circuits.
- [x] Interactive memory editor can edit ROM and RAM contents, resize between supported configurations, apply presets, and strictly validate imports without silently truncating invalid data.
- [x] Imported memory definitions are bounded and validated against address/data width and existing 2 MB circuit-import cap.
- [x] Focused tests, typecheck, production build, and live-browser editor verification pass without console errors.

### M4 Verification Record
- Added synchronous `RAM_LUT` blocks with separate `A0..A7`, `DI0..DI7`, `DO0..DO7`, `CLK`, and `WE` pins.
- RAM reads are asynchronous; writes occur only on rising clock edges with `WE=1`, preserving `0/1/Z/X` data.
- The interactive bottom memory editor now supports ROM and RAM, supported presets, zero/identity/7-segment presets, strict CSV import, and 16x4 through 256x8 configurations.
- Live browser verification placed a RAM block, opened the hex editor, applied the identity preset, and observed zero console errors.

### M4 Scope
RAM writes are synchronous on the rising edge of `CLK` when `WE=1`; reads are asynchronous. RAM exposes `A0..A7`, `DI0..DI7`, `DO0..DO7`, `CLK`, and active-high `WE`. Supported storage configurations match the existing ROM/LUT capacities. M5 and later remain locked.

---

## M5 — Test Vectors, Auto-Grading & Cloudflare Worker Share (`DONE`)

### Gate 5 Acceptance Criteria
- [x] CSV and JSON test-vector suites retain the existing 10,000-cycle cap and strict `0/1/Z/X` validation.
- [x] Auto-grading calculates an assignment score, pass threshold, correct-vector count, and coverage metrics.
- [x] Assignments round-trip with their circuit, test vectors, and pass threshold through a Zod-validated Cloudflare share payload.
- [x] Invalid or oversized assignment payloads are rejected without silently truncating vectors or bypassing circuit graph validation.
- [x] The Cloudflare Worker validates assignment API payloads and serves static NexGate assets.
- [x] Focused tests, `npm run verify`, and live-browser testbench/share verification pass without console errors.

### M5 Scope
Assignments are bounded at 10,000 vectors and 2 MB. Shared assignments use a URL-safe, Zod-validated payload containing the saved circuit, vector suite, and pass threshold. M6 and later remain locked until this gate passes.

### M5 Verification Record
- `npm run verify`: TypeScript, all 61 tests, Cloudflare Worker SSR build, and client production build passed.
- Live browser verification opened the Test Vectors dock and exposed pass-threshold, assignment-share, run, and grade controls.
- Live Worker verification returned `200` from `/api/assignment/validate` with a validated assignment title and no console errors.

---

## M6 — Structural Verilog & VHDL Export (FPGA Bridge) (`DONE`)

### Gate 6 Acceptance Criteria
- [x] Structural Verilog export remains IEEE-1364-safe and covers primitives, D-FF, ROM, and RAM bridges.
- [x] VHDL-2008 export provides sanitized entity/port/signal identifiers and structural combinational/sequential output.
- [x] Export modal exposes Verilog, VHDL, CircuiTikZ, and VCD formats for Research mode.
- [x] Layout 7 HDL panel exposes live Verilog and VHDL previews with copy/download controls.
- [x] ROM/RAM export contents stay bounded and are not silently truncated beyond their configured address/data widths.
- [x] Focused tests, `npm run verify`, and live-browser HDL export verification pass without console errors.

### M6 Scope
M6 adds target-neutral structural Verilog and VHDL-2008 bridge output. Vendor-specific constraint files, synthesis execution, and place-and-route tooling remain outside this milestone.

### M6 Verification Record
- `npm run verify`: TypeScript, all 64 tests, Worker SSR build, and client production build passed.
- Live browser verification opened Layout 7 HDL panel and switched between Verilog and VHDL previews.
- VHDL output rendered with IEEE library declarations and the safe entity/architecture structure; browser console remained clean.

---

## M7 — Rich I/O Peripherals, FSM Synth & Delta Step-Debugger (`DONE`)

### Gate 7 Acceptance Criteria
- [x] Rich I/O peripherals include RGB LED channels with 4-state simulation and live canvas rendering.
- [x] FSM synthesis accepts strict JSON state tables, bounds states/transitions, and generates Verilog or VHDL bridge HDL.
- [x] Delta Step-Debugger exposes step, pause/resume, clear, and bounded changed-node trace controls in the netlist inspector.
- [x] FSM and delta debugger imports/exports reject malformed or oversized payloads.
- [x] Focused tests, `npm run verify`, and live-browser FSM/peripheral/debugger verification pass without console errors.

### M7 Scope
M7 adds RGB LED output, JSON state-table FSM synthesis, and one-tick delta trace capture for the existing netlist diagnostics. Vendor-specific FPGA pin constraints and full RTL place-and-route remain outside this milestone.

### M7 Verification Record
- `npm run verify`: TypeScript, all 68 tests, Worker SSR build, and client production build passed.
- Live browser verification confirmed the RGB LED peripheral in the parts library, the FSM JSON/HDL panel, and the delta debugger controls.
- Browser console remained clean during M7 verification.

---

## M8 — Logisim `.circ` Importer, Full 74xx/4000 ICs & Multiplayer (`DONE`)

### Gate 8 Acceptance Criteria
- [x] Logisim `.circ` XML imports supported gates and I/O components safely within 2 MB and 500-node / 1,500-wire bounds.
- [x] Representative 4000-series CMOS parts are available in the catalog and evaluate through the 4-state engine.
- [x] Multiplayer collaboration uses a sanitized room ID and Zod-validated circuit snapshots over same-browser BroadcastChannel.
- [x] Incoming collaboration snapshots pass circuit graph and 2 MB/schema validation before loading.
- [x] Focused tests, `npm run verify`, and live-browser interop/collaboration verification pass without console errors.

### M8 Scope
M8 provides a bounded Logisim `.circ` importer for supported components/wires, representative CD4000-family CMOS blocks, and same-origin same-browser multiplayer presence/snapshot sync. Server-authoritative cloud rooms and CRDT conflict resolution remain outside this milestone.

### M8 Verification Record
- `npm run verify`: TypeScript, all 72 tests, Worker SSR build, and client production build passed.
- Live browser verification found the CD4001 4000-series entry and kept the browser console clean.
- `.circ` import, 4000 truth behavior, room-ID sanitization, and collaboration snapshot tests pass.

---

## M9 — Single-Screen Cockpit Polish, Cmd+K & Showcase Suite (`DONE`)

### Gate 9 Acceptance Criteria
- [x] Single-screen cockpit exposes the active view mode and compact live status in the primary toolbar.
- [x] `Ctrl/Cmd+K` palette remains fuzzy and searchable across commands, AI actions, components, and six showcase demos.
- [x] Showcase suite maps each demo to a real existing lab preset and supported cockpit view mode.
- [x] SHOWCASE toolbar entry opens the command palette for one-click demo discovery.
- [x] Focused tests, `npm run verify`, and live-browser palette/showcase verification pass without console errors.

### M9 Scope
M9 polish adds discoverability and cockpit coherence without changing the underlying engine or adding another simulation subsystem. The showcase suite is composed entirely of existing bounded lab presets.

### M9 Verification Record
- `npm run verify`: TypeScript, all 76 tests, Worker SSR build, and client production build passed.
- Live browser verification opened `Ctrl/Cmd+K`, searched `showcase`, and displayed six real showcase entries.
- Browser console remained clean during M9 verification.

---

## M10 — Final Comprehensive README.md & Documentation (`DONE`)

### Gate 10 Acceptance Criteria
- [x] README describes every completed milestone, current component catalog, security boundary, architecture, verification command, and deployment path.
- [x] Roadmap records M0–M9 as complete and M10 as the final release-documentation milestone.
- [x] Test inventory includes M1–M9 focused suites and the complete 76-test verification gate.
- [x] Release documentation is synchronized across README, ROADMAP, and repository structure.
- [x] `npm run verify` passes TypeScript, unit tests, and production SSR/client build.
- [x] Final live-browser release check shows no console errors.

### M10 Scope
M10 is the release-documentation pass. It does not add engine or UI features; it closes the v2.0 roadmap only after the existing implementation, verification, security, deployment, and browser evidence are accurately recorded.

### M10 Verification Record
- `npm run verify`: 76 tests passed, TypeScript passed, and both Cloudflare SSR and client production builds passed.
- Live browser verification loaded the landing page and workspace, opened `Ctrl/Cmd+K`, and observed zero console errors.

---

## M0 Baseline Summary (Completed v1.0 Phases 0–12)
- **Landing & Canvas**: `PredictiveArcCanvas`, 20px grid pan/zoom canvas, orthogonal wire routing, viewport culling, `<40%` LOD rendering, React `ErrorBoundary`, and 15s IndexedDB crash recovery.
- **Engine & IC Library**: 4-state (`0/1/Z/X`) simulator (`src/engine/simulator.ts`), `MinHeapEventQueue` & `FlatPinBuffer` (`src/engine/simWorkerCore.ts`), Web Worker client, 26 `74xx` TTL DIP ICs plus representative 4000-series CMOS blocks (`src/data/icCatalog.ts`), `timingSpecs.ts`, `timingCheck.ts`, `netResolver.ts`.
- **Instruments, AI & Exports**: 8-Channel Logic Analyzer, Quine-McCluskey Logic Converter, ROM/LUT editor, Stuck-At pin faults, Headless Testbench modal, BYOK AI Agent, 7 workspace layouts, `Ctrl/Cmd+K` Command Palette, CircuiTikZ / Verilog / VCD exports, and offline PWA guard.

---

## M11 — Crash-Proof MNA Analog Solver & Universal Component Library (`DONE`)

### Gate 11 Acceptance Criteria
- [x] All existing repository unit tests (76 tests), component interactions (rotate, wire snap, copy/paste), and digital showcase demos pass with 100% compatibility and zero regressions.
- [x] Existing shared primitives (`SWITCH`, `PUSH_BTN`, `CLK`, `PROBE`, `LED_BAR4`, `RGB_LED`, `VCC`, `GND`, `CircuitWire`) upgraded to support continuous electrical parameters (`vForward`, `iMax`, `rOn`, `rOff`, `riseFallNs`, `vHigh`, `vLow`) alongside 4-state digital logic.
- [x] Every new analog, passive, semiconductor, linear IC, and virtual instrument component renders with crisp IEEE/IEC vector symbols matching NexGate's Violet-Obsidian theme (`#0E0D15`, `1.5px` strokes, `rx="2"`, `20px` snap) and exposes editable physical/SPICE parameters in the existing Properties inspector.
- [x] Both introductory ECE1002 circuits (full-wave bridge rectifier, Zener regulator, BJT common-emitter amplifier, inverting Op-Amp) and advanced PhD-level topologies (CMOS current mirror, differential pair, 2nd-order Sallen-Key active filter, LC Colpitts oscillator, and buck converter) converge accurately without singular-matrix crashes or UI freezes.
- [x] Mixed-signal schematics auto-insert ADC/DAC interface bridges cleanly and stream continuous voltage/current/Bode traces into the existing bottom waveform dock.
- [x] Intentional fault topologies (floating subcircuit, shorted voltage sources, pure current-source cutset) display clean ERC warnings with zero unhandled exceptions or `NaN` propagation.
- [x] Live Chrome Browser Subagent builds and simulates both an analog/semiconductor circuit and an existing digital showcase circuit with zero console errors.

### M11 Verification Record
- `npm run verify`: TypeScript (`tsc --noEmit`), all 89 tests across 24 suites (`76` digital regression + `13` new `v3AnalogMna.test.ts` & `v3MixedSignalAndCatalog.test.ts`), Cloudflare Worker SSR build, and Vite client production build passed.
- Live Chrome Browser Subagent verified 5.1V Zener regulator (`VDC-1` 12V -> `RES-2` 1kΩ -> `ZENER-3` `5.11V` / `VOLT-4` `511nA`, exact `82.7mW` conservation), `[ TIME | AC BODE ]` switching, parallel voltage-source ERC loop protection, and `Full Adder` / `Divide-by-4 Counter (74LS73N)` digital presets with `0` console errors, `0` page errors, and `0` `NaN`/`Infinity`.

---

## M12 — Full-Stack Copy, Metadata & AI Prompt Rebrand (Zero UI Change) (`DONE`)

### Gate 12 Acceptance Criteria
- [x] Zero user-facing, HTML meta, manifest, Worker, or AI system prompt strings claim NexGate is restricted only to Digital Logic Design.
- [x] Chrome Browser Subagent confirms zero layout, CSS, or responsive regressions across landing page and workspace view modes/layouts.

### M12 Verification Record
- Search audit across `index.html`, `public/manifest.webmanifest`, `src/worker.ts`, `src/agent/providerClient.ts`, and `src/components/*.tsx` confirmed zero remaining DLD-only labels or restrictions.
- `npm run verify`: TypeScript (`tsc --noEmit`), 89/89 unit tests across 24 suites, Cloudflare Worker SSR bundle, and Vite client production build passed cleanly.
- Live Chrome Browser Subagent verified updated SEO title, all 5 LandingPage slides, zero horizontal overflow (`scrollWidth === innerWidth`), workspace default-expanded Analog Sources & Passives drawers, `8-CH MIXED-SIGNAL SCOPE` tab/header, `SIGNAL & VOLTAGE LEGEND`, `Ctrl+K` Command Palette, `Alt+1`/`Alt+2` layout switching, `0` console errors, and `0` page errors.

---

## M13 — Pre-Wired Universal Analog & Mixed-Signal Showcase Suite (`IN_PROGRESS`)

### Gate 13 Acceptance Criteria
- [ ] All existing digital and 3 new analog/mixed-signal showcase circuits (Full-Wave Bridge Rectifier & Zener Regulator, BJT Common-Emitter Amplifier & RC Filter, Inverting Op-Amp & 555 Timer Astable Oscillator + mixed-signal counter) load cleanly in `< 100ms` and simulate accurately in the live browser.

---

## M14 — Final Release Documentation & README.md Sync (`LOCKED`)

### Gate 14 Acceptance Criteria
- [ ] Repository root `README.md` and `ROADMAP.md` accurately reflect 100% of completed NexGate v3.0 features, creator attribution (Suraj Patro), verification commands, and security boundaries with zero broken links or placeholder text.

---

## M15 — Electrical Data Table Generator (Voltage, Current, Power & Sweeps) (`LOCKED`)

### Gate 15 Acceptance Criteria
- [ ] Generates a live structured **Electrical Operating-Point & Parametric Table** for any simulated analog or mixed-signal schematic (listing per-component / per-net Voltage in V, Branch Current in A, Power in W, operating region, and optional parametric value sweeps).
- [ ] Displays the rendered table inside the existing workspace/export views (alongside `generateMarkdownTruthTable` in `src/utils/export.ts`, `ExportModal.tsx`, and `RightStudioInspector.tsx`) with Markdown and CSV export support.
- [ ] Passes `npm run verify` and Chrome live-browser verification with zero console errors or UI layout breakage.
