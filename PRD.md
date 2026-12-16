# NexGate v3.0: Universal Analog, Mixed-Signal & Digital Circuit Simulator PRD

> **Repository:** `patro15064-png/nexgate` | **Creator / Lead Architect:** Suraj Patro (`patro15064@gmail.com`)  
> **Core Stack (Verified Ground Truth):** React 19 (`^19.3.1`), TypeScript (`^7.0.2`), Vite 8 (`^8.4.0`), Tailwind CSS (`^3.4.19`), HTML5 2D `PredictiveArcCanvas`, Hybrid 4-State Digital + MNA Analog Solver, Cloudflare Workers (`@cloudflare/vite-plugin` + `cf/config`) with static `ASSETS` binding  
> **Target IDE:** Google Antigravity (`@PRD.md`)

---

## Reconciliation Note (Codebase Ground-Truth Audit)

Audited on `2026-12-16` against live repository files (`ROADMAP.md`, `README.md`, `package.json`, `index.html`, `cloudflare.config.ts`, `src/worker.ts`, `src/**`, `tests/**`) with `npx tsc --noEmit` (exit 0) and `npm test` (**76/76 tests across 24 suites passing**):

1. **Completed Baseline (`M0`–`M10` `DONE`):** `ROADMAP.md` records `M0` through `M10` (plus Foundation Phases 0–12) as `DONE`. Existing digital simulation, 26 `74LSxx` DIP ICs + 7 CMOS `40xx` ICs (`src/data/icCatalog.ts`), `BUS4`, `SUB_CIRCUIT` hierarchy, `ROM_LUT`/`RAM_LUT`, testbench/assignment sharing, Verilog/VHDL/CircuiTikZ/VCD exports, Logisim `.circ` importer, multiplayer, and 6-demo showcase suite remain untouched and protected by regression tests.
2. **Tech Stack & Worker Entrypoint Corrections:**
   - `package.json` uses React `19.3.1`, TypeScript `7.0.2`, Vite `8.4.0`, Zustand `5.1.0`, Zundo `2.3.0`, Zod `4.6.7`, ELKjs `0.12.2`, `lz-string` `1.5.0`, and Node's native test runner (`node --test --test-concurrency=1` with explicit test files in `scripts.test` and `scripts.verify`).
   - `PredictiveArcCanvas` in `src/components/LandingPage.tsx` is a custom HTML5 2D `<canvas>` renderer (not Three.js; `three` is not installed).
   - Cloudflare Workers configuration lives in `cloudflare.config.ts` and `src/worker.ts` using `bindings.assets()` (`ASSETS` static assets + `POST /api/assignment/validate`) — there is no `wrangler.toml`, `workers/` directory, KV, R2, or Durable Objects binding.
3. **Cockpit View Modes & Preserved Layout Definitions:**
   - Active `src/components/Workspace.tsx` renders the unified 4-zone single-screen cockpit with **5 view modes (`Alt+1..5`: `design | scope | synth | hdl | lab` in `src/utils/viewModePrefs.ts`)** verified by `tests/m9CockpitShowcase.test.ts`.
   - Legacy `src/utils/layoutPrefs.ts` (`workspaceLayout: '1'..'7'`), `src/components/Instruments.tsx`, and `src/components/BottomPartsTray.tsx` remain in `src/` and are asserted by `tests/phase9UiAndPalette.test.ts` (`WORKSPACE_LAYOUTS.length === 7`). All v3.0 additions preserve both the 5 active cockpit modes and the 7 layout definitions with zero CSS/geometry changes.
4. **Catalog & Test Integrity Guards:**
   - `tests/m1EngineAndRace.test.ts` asserts `PHASE3_CATALOG.filter(c => c.category === 'ttl-74xx')` contains exactly 26 `74LS*` and 7 `40xx` ICs. Therefore, new universal analog/semiconductor/instrument components belong in `src/data/analogCatalog.ts` and are merged into `COMPONENT_CATALOG` in `src/data/components.ts` without altering `PHASE3_CATALOG`.
   - `tests/m9CockpitShowcase.test.ts` asserts `SHOWCASE_SUITE.length === 6` and `VIEW_MODES.length === 5`. Expanding `SHOWCASE_SUITE` with analog/mixed-signal demos is strictly gated to **M13** (after `M11` and `M12` complete).
5. **Phase Numbering Normalization (Self-Corrected to `M11`–`M14`):** `ROADMAP.md` uses sequential `M0`–`M10` milestone numbering (and the PDF already references `Gate 12 Acceptance Criteria` under Phase B). Therefore, Phases A–D / `v3-P1`–`v3-P4` map directly to **`M11` (`IN_PROGRESS`)**, **`M12` (`LOCKED`)**, **`M13` (`LOCKED`)**, and **`M14` (`LOCKED`)** continuing sequentially from `M10`.

---

## 0. Existing Repository Audit & v3.0 Strategic Objective

### 0.1 Repository Baseline Verification & Living PRD Self-Correction
- **No Duplicate Work:** Any feature already implemented and verified in `M0`–`M10` stays untouched and remains marked `DONE`.
- **Strict Non-Regression:** All 76 existing unit tests, truth-table suites, and 6 digital showcase circuits must continue passing throughout every v3.0 phase.

### 0.2 v3.0 Strategic Objective: Universal Circuit Design + Inclusive Copy
Expand NexGate beyond Digital Logic Design (DLD) so students, engineers, and PhD researchers can build any electrical, analog, semiconductor, RF/power-electronics, or mixed-signal circuit (covering ECE1002 fundamentals through graduate-level analog/IC design) while preserving the existing Violet-Obsidian UI layout and styling:
- **Reference, Upgrade & Harmonize Existing Primitives:** Inspect existing gates, switches (`SWITCH`, `PUSH_BTN`), clocks (`CLK`), LEDs/probes (`PROBE`, `LED_BAR4`, `RGB_LED`), wire-routing (`src/utils/wireRouter.ts`), rotation transforms (`src/data/components.ts`), and inspector fields (`src/components/RightStudioInspector.tsx`). Upgrade existing shared primitives (`SWITCH`, `PUSH_BTN`, `CLK`, `PROBE`, `LED_BAR4`, `RGB_LED`, `CircuitWire`) to be dual-mode electrical/digital (`V_f`, `I_max`, `R_on`/`R_off`, rise/fall edge time, logic thresholds) and render every new IEEE/IEC analog & semiconductor symbol with matching vector stroke weights (`strokeWidth="1.5"`), Violet-Obsidian palette (`#8B5CF6` / `#A78BFA`, `#10B981`, `#38BDF8`, `#F59E0B`), `20px` grid snap, and pin-attachment mechanics.
- **PhD-Grade Physics & Crash-Proof Hybrid Mixed-Signal Solver:** Couple a SPICE-compatible Modified Nodal Analysis (MNA) continuous-time DC/Transient/AC small-signal solver (`src/engine/analogMna.ts`) cleanly into `src/engine/simulator.ts` and `src/engine/simRunner.ts` via non-blocking rAF frames, singular-matrix regularization (`Gmin = 1e-12` S), source stepping, Newton-Raphson `pnjlim` limiting, topology pre-checks, and adaptive Gear-2 / Trapezoidal timestep control.
- **Universal Copy & Metadata Update (Zero Layout Change, `M12`):** Audit and update every frontend (`index.html`, `public/manifest.webmanifest`, `src/components/LandingPage.tsx`, `src/components/Workspace.tsx`, `src/components/Sidebar.tsx`, `src/components/Canvas.tsx`, `src/components/CommandPalette.tsx`, `src/components/ShortcutsModal.tsx`, `src/components/ExportModal.tsx`), worker (`src/worker.ts`), and AI prompt (`src/agent/providerClient.ts`) text string that limits NexGate solely to Digital Logic Design—without altering CSS, grid dimensions, icons, or cockpit geometry.

---

## 1. Anti-Hallucination & Crash-Prevention Guardrails
Stored verbatim in `.agents/rules/nexgate-strict.md` (`trigger: always_on`).

---

## 2. Antigravity Execution Workflow Per Milestone
1. **Audit & Clarify (`/grill-me`):** Inspect existing engine hooks, component registry, landing page copy, and Worker routes in `src/` so new analog/mixed-signal types sync cleanly with existing schematic serialization (`src/utils/security.ts`).
2. **Plan (`/plan`):** Produce a concrete Implementation Plan Artifact listing exact files to create/modify, MNA solver safeguards, TypeScript interfaces, and regression tests. Wait for user approval before writing code.
3. **Implement:** Build the MNA nodal solver, Newton-Raphson semiconductor models, ADC/DAC bridge, analog component definitions, and upgraded dual-mode primitives modularly across `src/types/`, `src/data/`, `src/engine/`, `src/utils/`, `src/store/`, and `src/components/`.
4. **Verify (Terminal + Chrome Subagent):** Execute `npx tsc --noEmit`, `npm test`, `npm run verify`, and live Chrome Subagent canvas testing across both analog and existing digital circuits with visual Artifact proof.
5. **Gate Sign-Off:** Update `ROADMAP.md` with test results and unlock the next milestone.

---

## 3. Crash-Proof Architecture & Copy Synchronization Spec

### 3.1 Hybrid Analog–Digital Engine Synchronization (Zero-Crash Contract)
- **Backward-Compatible Net & Component Schema (`src/types/circuit.ts` & `src/utils/security.ts`):**
  - Extend `CircuitNode`, `PinDefinition`, and `CircuitWire` with optional `domain?: 'digital' | 'analog' | 'hybrid'` (defaulting to `'digital'` when omitted) and optional typed `analogParams` / `analogState` / `wireAnalogState`.
  - All existing `.nexgate.json` circuits, Logisim `.circ` imports, `#ckt=` / `#assignment=` URL payloads, and `src/worker.ts` `/api/assignment/validate` payloads load without migration errors.
- **Auto-Inserted ADC / DAC Bridge Nodes:**
  - When an analog pin connects to a digital gate/IC input—or a digital gate output drives a passive/semiconductor/analog net—the mixed-signal netlist compiler automatically inserts a zero-latency `ADCBridge` (converting continuous node voltage $V(n)$ to `0 | 1 | 'X'` with configurable `vIl`, `vIh`, Schmitt hysteresis) or `DACBridge` (driving `vOh`, `vOl` through finite output impedance `rOut`, or `R_off = 10MΩ` for `'Z'`) without manual wiring.
- **Numerical Stability & Guardrails:**
  - **Singular Matrix Protection:** Stamp `Gmin = 1e-12` S between every floating analog node and ground (`node 0`) and implement source-stepping fallback (`alpha: 0 -> 1`). If a schematic has analog sources/components without an explicit `GND` symbol, auto-reference the negative terminal of the primary voltage source with a non-blocking ERC info hint.
  - **Topology Pre-Check:** Detect parallel ideal voltage sources / zero-resistance V-loops and pure current-source cutsets before LU factorization, surfacing non-crashing `ErcViolation` warnings (`voltage_loop`, `current_cutset`, `floating_subcircuit`) instead of `NaN`/`Infinity`.
  - **Frame-Budget Watchdog:** Execute transient sub-steps inside a bounded loop (`maxSubstepsPerFrame = 500`, `<= 16ms` budget) and keep Newton-Raphson iterations bounded with `pnjlim` junction limiting.

### 3.2 Front-End & Back-End Copy Rebrand Matrix (Zero UI Layout Changes — `M12`)
| Target Layer / File Area | Current DLD-Only Framing | New Universal Framing (Zero UI Change) |
| --- | --- | --- |
| `index.html`, `public/manifest.webmanifest` & SEO Meta | Titles/descriptions stating NexGate is strictly a "Digital Logic & 74xx TTL Simulator". | `NexGate — Universal Analog, Digital Logic & Mixed-Signal Circuit Simulator` (covering DC/AC, semiconductors, 74xx/CMOS ICs, and mixed-signal). |
| `src/components/LandingPage.tsx` Hero & Feature Cards | Copy claiming NexGate is built only for logic gates, truth tables, and DLD coursework. | Explicitly highlight both Digital Logic Design (gates, FSMs, RAM/ROM, HDL) and General Electrical & Analog Circuits (KVL/KCL, RLC, diodes, BJTs, MOSFETs, Op-Amps). |
| Workspace Vault, Tooltips & Empty States (`Sidebar.tsx`, `Canvas.tsx`, `CommandPalette.tsx`, `ShortcutsModal.tsx`) | Category descriptions and canvas hints referencing only digital pins and logic states. | Inclusive hints covering voltage/current probes, passive RLC components, semiconductor models, and 4-state digital signals in the existing Left Vault & HUD. |
| BYOK AI Agent System Prompt (`src/agent/providerClient.ts`) | Prompt instructing the AI assistant solely as a Digital Logic & 74xx TTL agent. | Dual-domain hardware engineering prompt fluent in Digital Logic (`74xx`/`4000`, FSM, HDL) and Analog/Electrical analysis (nodal equations, rectifiers, amplifiers, filters, 555 timers) plus `analogParams` validation in `src/agent/circuitTools.ts`. |
| Cloudflare Worker Share & OG Cards (`src/worker.ts`, `src/utils/assignmentShare.ts`) | Worker routes / share metadata focused on DLD-only labels. | Updated share/validation metadata reflecting universal analog, mixed-signal, and digital schematics. |

---

## 4. Detailed Continuation Specifications (v3.0 Phases)

### Milestone `M11` (Phase A — `IN_PROGRESS`): Crash-Proof MNA Analog Solver & Universal Component Library
- **Existing Component & Canvas Refactor (Sync & Upgrade First):** Upgrade `SWITCH`, `PUSH_BTN`, `CLK`, `PROBE`, `LED_BAR4`, `RGB_LED`, `VCC`, `GND`, and `CircuitWire` to natively carry continuous electrical parameters (`vOn`, `vOff`, `rOn`, `rOff`, `vForward`, `iMax`, `riseFallNs`, `vHigh`, `vLow`) alongside 4-state digital logic. Ensure every new component uses existing Violet-Obsidian vector styling (`#0E0D15` fill, `1.5px` stroke, `rx="2"`), selection halos, keyboard rotation (`R`), `20px` grid snap, and orthogonal wire snapping.
- **PhD-Grade SPICE-Accurate MNA Solver (`src/engine/analogMna.ts`) + Mixed-Signal Coupling (`src/engine/simulator.ts`):**
  - DC Operating Point (`Gmin = 1e-12` S + source stepping),
  - Adaptive Gear-2 / Trapezoidal Transient Integration (zero numerical ringing on LC/switching circuits),
  - Small-Signal AC Frequency Sweep (magnitude dB / phase deg Bode sweep data),
  - Full Non-Linear Companion Models with `pnjlim` voltage limiting: Shockley Diode (breakdown `BV`, emission `N`, `Is`, junction capacitance `Cjo`), Ebers-Moll + Early-effect BJT (`NPN`/`PNP` with `Bf`, `Br`, `Is`, `Vaf`), Shichman-Hodges Level-1/2 MOSFET (`NMOS`/`PMOS` enhancement/depletion with `Vth`, `Kp`, `W`, `L`, `lambda`), JFET (`NJF`/`PJF`), Finite-GBW / Slew-Rate / Rail-Saturating Op-Amp (`LM741`/`TL072`/`IDEAL_OPAMP`),
  - Topology pre-check ERC warnings (parallel ideal voltage sources, inductor loops, floating cutsets) & Schmitt/TTL/CMOS ADC/DAC mixed-signal bridges.
- **Complete Universal Component Catalog (`src/data/analogCatalog.ts` merged into `src/data/components.ts`):**
  - **Sources & Reference (`analog-sources`):** `DC_V_SOURCE`, `DC_I_SOURCE`, `AC_FUNC_GEN` (Sine/Square/Triangle/Pulse/Chirp/PWL), `VCVS`, `VCCS`, `CCVS`, `CCCS`, `VCC_RAIL` / `VEE_RAIL` (or configurable rail voltage on `VCC` + `VDD_RAIL`/`VEE_RAIL`), Reference `GND` (dual-mode).
  - **Passive, Magnetic & Electromechanical (`analog-passive`):** `RESISTOR` (resistance, tolerance/tempco), `POTENTIOMETER` (interactive wiper slider in `RightStudioInspector.tsx`), `CAPACITOR` (capacitance, ESR, initial voltage `ic`), `INDUCTOR` (inductance, DCR, initial current `ic`), `TRANSFORMER` / `COUPLED_INDUCTORS`, `TX_LINE` (lossy RC/transmission line), `SPST_SW`, `SPDT_SW`, `RELAY`, `FUSE`.
  - **Semiconductors & Linear ICs (`analog-semi`):** `DIODE`, `ZENER_DIODE`, `SCHOTTKY_DIODE`, `VARACTOR_DIODE`, `BRIDGE_RECTIFIER`, `BJT_NPN`, `BJT_PNP`, `MOSFET_NMOS`, `MOSFET_PMOS`, `MOSFET_DEP`, `JFET_N`, `JFET_P`, `OPAMP_IDEAL`, `OPAMP_LM741`, `OPAMP_TL072`, `COMP_LM339`, `TIMER_555`, `REG_78XX`, `REG_79XX`.
  - **Virtual Instruments & PhD Diagnostics (`analog-meters`):** Inline `VOLTMETER`, `AMMETER`, `WATTMETER`, `DIFF_PROBE`, `OSC_PROBE` streaming continuous voltage `V(t)`, current `I(t)`, power `P(t)`, and AC Bode magnitude/phase into `LogicAnalyzer.tsx` / Bottom Workbench Dock without layout changes.

### Milestone `M12` (Phase B — `LOCKED`): Full-Stack Copy, Metadata & AI Prompt Rebrand (Zero UI Change)
- Update all DLD-only copy across `index.html`, `public/manifest.webmanifest`, `LandingPage.tsx`, `Workspace.tsx`, `Sidebar.tsx`, `Canvas.tsx`, `CommandPalette.tsx`, `ShortcutsModal.tsx`, `ExportModal.tsx`, `src/worker.ts`, and `src/agent/providerClient.ts`.
- Verify zero CSS/layout/spacing regressions across Landing Page and Workspace view modes/layouts in Chrome Browser Subagent.

### Milestone `M13` (Phase C — `LOCKED`): Pre-Wired Universal Analog & Mixed-Signal Showcase Suite
- Extend `src/data/presets.ts` and `src/data/showcase.ts` (updating `tests/m9CockpitShowcase.test.ts` accordingly) with:
  1. Full-Wave Bridge Rectifier & Zener Regulator
  2. BJT Common-Emitter Amplifier & RC Filter
  3. Inverting Op-Amp & 555 Timer Astable Oscillator driving a mixed-signal digital counter.

### Milestone `M14` (Phase D — `LOCKED`): Final Release Documentation & `README.md` Sync
- Update `README.md` and sign off `ROADMAP.md` crediting Suraj Patro (`patro15064@gmail.com`).

---

## 5. Continuation Roadmap Tracker
Synced in `ROADMAP.md` (`M0`–`M10` `DONE`; `M11` `IN_PROGRESS`; `M12` through `M14` `LOCKED`).
