<div align="center">

<br />

<a href="https://nexgate.patro15064.workers.dev">
  <img src="public/nexgate-logo.png" alt="NexGate — Digital Logic & 74xx TTL Simulator" width="392" />
</a>

### Browser-Native Digital Logic & 74xx TTL Hardware EDA Workbench

**Zero-install schematic capture, 4-state (`0 / 1 / Z / X`) simulation, 26 pin-accurate 74xx DIP ICs plus 4000-series CMOS blocks, 60fps 8-channel oscilloscope, Quine-McCluskey K-Map synthesis, Verilog/VHDL export, and a BYOK AI schematic agent — built in a flat Violet-Obsidian engineering aesthetic.**

<p>
  <a href="https://nexgate.patro15064.workers.dev"><strong>🚀 Launch Live App</strong></a>
  &nbsp;·&nbsp;
  <a href="#-74xx-ttl-ic--component-library"><strong>74xx IC Library</strong></a>
  &nbsp;·&nbsp;
  <a href="#-security-by-design"><strong>Security Controls</strong></a>
  &nbsp;·&nbsp;
  <a href="#-local-development--deployment"><strong>Self-Host / Deploy</strong></a>
</p>

<p>
  <a href="https://nexgate.patro15064.workers.dev"><img src="https://img.shields.io/badge/Live_Demo-Cloudflare_Workers-F38020?style=flat-square&logo=cloudflare&logoColor=white" alt="Live on Cloudflare Workers" /></a>
  <a href="https://github.com/patro15064-png/nexgate/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/patro15064-png/nexgate/ci.yml?branch=main&style=flat-square&label=CI" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-A78BFA?style=flat-square" alt="MIT License" /></a>
</p>

</div>

---

## Why NexGate?

University Digital Logic Design (DLD) labs deserve modern EDA ergonomics without bloated desktop installers or login walls. NexGate runs entirely client-side on the edge and delivers KiCad/Linear-inspired precision in a sharp `#08070C` Violet-Obsidian workspace:

| Capability | What NexGate Ships Out of the Box |
| --- | --- |
| **4-State Simulation Engine** | Event-driven `0 / 1 / Z / X` propagation, weak pull-up/down resolution, race-safe sequential logic, a **64-step oscillation guard** with offending-loop highlighting, and a topological fast path. The M1 benchmark verifies 520 gates across 33 half-cycles in a `<16.6ms` frame budget. |
| **4-Bit Bus Bundles** | Explicit `BUS4` pin widths carry ordered `0 / 1 / Z / X` tuples through `BUS_COMBINE4`, `BUS_SPLIT4`, and `HEX_DISP4`; connected bus wires render as thicker bundles. |
| **Pin-Accurate 74xx & CMOS DIP ICs** | **26** datasheet-verified `74LSxx` DIP-14/16/20 chips plus representative `4001/4011/4013/4017/4069/4071/4081` CMOS blocks, counter-clockwise pin numbering, and toggleable **`VCC/GND: STRICT \| AUTO`** power enforcement. |
| **90° Orthogonal Schematic** | Infinite `20px` dot-grid canvas, cursor-anchored zoom (`25%–300%`), `Space+Drag` / middle-mouse pan, junction dots, net highlighting, and `50`-step Undo/Redo (`Ctrl+Z`/`Y`). |
| **8-Channel Logic Analyzer** | Full-width collapsible `156px` bottom oscilloscope capturing at `60fps` with `CH1–CH8` color probes, `0.5s–10.0s` time window, history scroll, and `T={ms}ms` crosshair. |
| **Bidirectional Logic Converter** | Scans live circuits into Truth Tables + SOP/POS, renders interactive `2–4` variable Gray-code **K-Maps** (with Quine-McCluskey simplifier), and auto-wires Gate or NAND-Only circuits via **ELKjs**. |
| **BYOK OpenCode AI Agent** | Embedded Right-Dock multi-turn chat (`Ctrl+K`) supporting OpenAI, Anthropic, Google Gemini & OpenRouter via your own key, Zod-checked tool calls, rate limiting, and **Apply / Reject** diff previews. |
| **Dual-Mode & 7-Layout Switcher** | Progressive **`[ LAB \| RESEARCH ]`** disclosure toggle (zero research clutter in `LAB`) plus live **`[ VIEW: 1 \| 2 \| 3 \| 4 \| 5 \| 6 \| 7 ] ★`** hot-swappable workspace layouts (Oscilloscope Bench Split, AI Co-Pilot Left-Rail, Bottom Component Tray, Quad-Pane Cockpit, Zen Canvas + `Ctrl+K`, Logic-First Split Lab, Hardware HDL Studio) persisted via Zod `WorkspaceLayoutSchema` (`nexgate_layout_id`). |
| **Nanosecond Timing & IEEE-1164 ERC** | Authentic SN74LSxx datasheet `$t_{PLH}/t_{PHL}$` delta-time event simulation (`TIMING: REAL (ns)`), static-0/static-1 glitch detection, flip-flop `$t_{su}/t_h$` race alerts (`SETUP RACE`), Always-Active `1+0 -> X` bus contention ERC, and `T1/T2` `Δt` oscilloscope cursors. |
| **RAM/ROM/LUT, Faults & Testbench** | Configurable programmable **`RAM / ROM / LUT`** blocks (`16x4`–`256x8` Hex/Bin/CSV editor, capped at `64 KB`), synchronous RAM writes on rising `CLK` + active-high `WE`, right-click **`S-A-0` / `S-A-1` / `OPEN`** pin fault injection, and headless Web Worker JSON/CSV **Testbench Runner** (`<= 10,000` cycles, coverage & timing metrics). |
| **Test Assignments & Worker Share** | Zod-validated CSV/JSON assignments, configurable pass thresholds, deterministic vector grading, and 2 MB-bounded Cloudflare assignment share links that restore the saved circuit and test suite. |
| **Rich I/O, FSM & Delta Debug** | RGB LED peripheral, bounded JSON state-table FSM synthesis for Verilog/VHDL, and a live netlist delta-step debugger with bounded changed-node traces. |
| **Logisim & Multiplayer Interop** | 2 MB-bounded Logisim `.circ` XML import, representative CMOS 4000-series IC library entries, and same-browser BroadcastChannel multiplayer snapshots. |
| **Cockpit & Showcase Suite** | Five single-screen view modes, `Ctrl/Cmd+K` fuzzy command/component palette, compact active-view telemetry, and six one-click lab showcase demos. |
| **Academic Exports & Air-Gap PWA** | TeX-escaped **`CircuiTikZ` (`.tex`)**, IEEE-1364 **Structural Verilog (`.v`)**, VHDL-2008 **structural HDL (`.vhd`)**, IEEE **`.vcd`** waveform dumps, offline Service Worker PWA cache (`sw.js`), and 1-click **Air-Gapped Institutional Lock** blocking external network, AI API, and cross-origin bridge calls. |
| **Sub-Circuits & Lab Export** | Marquee drag-select **Pack/Unpack** into nested `SUB_CIRCUIT` blocks (maximum 8 levels), with fanout-safe ports, scalar `0 / 1 / Z / X` and `BUS4` propagation, and persistent sequential state; plus **6** pre-wired DLD labs, Saved Vault (IndexedDB + `.nexgate.json`), exports, share URLs, and an origin-checked `postMessage` bridge. |

---

## System Architecture

```mermaid
flowchart LR
  UI["Option 2 EDA Workspace<br/>Toolbar · Rail+Drawer · Canvas · Bottom Scope · Right Dock"]
  Store["Zustand + Zundo Store<br/>50-Step Undo/Redo · Sub-Circuit Pack/Unpack"]
  Engine["Simulation Engine<br/>4-State 0/1/Z/X · Typed 4-Bit Bus Bundles · Delta Scheduler · 64-Step Guard · 74xx Evaluator"]
  Synth["Synthesizer & Safe Parser<br/>Zero-eval Recursive Descent · Quine-McCluskey · ELKjs"]
  Agent["BYOK AI Agent<br/>keyVault · rateLimiter · Zod circuitTools · Diff"]
  Bridge["Export & App Bridge<br/>XML-Escaped SVG/PNG · Markdown TT · lz-string · postMessage"]

  UI <--> Store
  Store --> Engine
  Engine --> Store
  UI --> Synth --> Store
  Agent -->|Apply Diff| Store
  Store --> Bridge
```

---

## 74xx TTL IC & Component Library

<details>
<summary><strong>Click to expand all 26 74xx DIP ICs, Discrete Flip-Flops, Plexers, Displays & 6 Lab Presets</strong></summary>

### 74xx Series DIP Packages (26 ICs)
- **Gates (`DIP-14`)**: `74LS00` (Quad 2-In NAND), `74LS02` (Quad 2-In NOR), `74LS04` (Hex Inverter), `74LS08` (Quad 2-In AND), `74LS10` (Triple 3-In NAND), `74LS20` (Dual 4-In NAND), `74LS32` (Quad 2-In OR), `74LS86` (Quad 2-In XOR)
- **Flip-Flops & Counters**: `74LS73N` (Dual JK w/ Clear, `DIP-14`), `74LS74` (Dual D w/ Preset & Clear, `DIP-14`), `74LS90` (Decade BCD Counter, `DIP-14`), `74LS93` (4-Bit Binary Counter, `DIP-14`), `74LS161` (4-Bit Sync Binary Counter, `DIP-16`), `74LS193` (4-Bit Sync Up/Down Counter, `DIP-16`), `74LS194` (4-Bit Bidirectional Universal Shift Register, `DIP-16`)
- **Arithmetic, Comparators & Bus**: `74LS83` (4-Bit Binary Full Adder, `DIP-16`), `74LS85` (4-Bit Magnitude Comparator, `DIP-16`), `74LS245` (Octal 3-State Bus Transceiver, `DIP-20`)
- **Decoders, Encoders & Multiplexers (`DIP-16`)**: `74LS47D` (BCD-to-7-Seg Active-LOW), `74LS48` (BCD-to-7-Seg Active-HIGH), `74LS138` (3-to-8 Decoder), `74LS139` (Dual 2-to-4 Decoder), `74LS148` (8-to-3 Priority Encoder), `74LS151` (8-to-1 MUX), `74LS153` (Dual 4-to-1 MUX), `74LS157` (Quad 2-to-1 MUX)

### Discrete Blocks, I/O & 4-Bit Bus
- **I/O & Rails**: Key-bound Toggle Switch (`A–Z`, `Space`), Momentary Push Button, 4-Bit DIP Switch (`DIP_SW4`), Adjustable Hz Clock (`0.5–20 Hz`), Logic Probe (`LED`), 4-LED Bar (`LED_BAR4`), RGB LED (`RGB_LED`), `VCC`, `GND`, `PULL_UP`, `PULL_DOWN`
- **Basic Gates & Buffers**: 2/3/4-input `AND`, `OR`, `NAND`, `NOR`, 2/3-input `XOR`, `XNOR`, `NOT`, `BUFFER`, Tri-State `TRI_BUF`
- **Sequential & Plexers**: `SR_LATCH`, `D_FF`, `JK_FF`, `T_FF` (with `PRE`/`CLR`), `MUX_4X1`, `DEMUX_1X4`, `DEMUX_1X8`, `SEVEN_SEG` (toggleable `CA`/`CC`), `HEX_DISP4`, `BUS_COMBINE4`, `BUS_SPLIT4`

### 6 Pre-Wired DLD Lab Presets
1. **Full Adder (Combinational)** — 3-input `A + B + Cin -> SUM & COUT`
2. **4-Bit Ripple Adder (`74LS83`)** — Dual `DIP-SW4` operands wired into 4-LED Bar, HEX display & `C4`
3. **BCD Counter + 7-Seg (`74LS90 + 74LS48`)** — Decade counter driving Active-HIGH 7-Segment (`0..9`)
4. **Divide-by-4 Counter (`74LS73N`)** — Dual neg-edge JK flip-flop ready for `/2` and `/4` oscilloscope traces
5. **4-Bit Shift Register (`74LS194`)** — Bidirectional shift register walking bits across 4-LED Bar
6. **4-Bit Comparator (`74LS85`)** — Live `A > B`, `A = B`, `A < B` probes across dual 4-bit DIP switches

</details>

---

## Security by Design

NexGate enforces strict client-side security controls across parsing, imports, AI tooling, exports, and edge deployment:

- **Zero Dynamic Code Execution**: Zero `eval()`, `new Function()`, or `dangerouslySetInnerHTML`. Boolean expressions run through a bounded recursive-descent parser ([`booleanParser.ts`](src/engine/booleanParser.ts), max `512` chars & `64` nesting depth).
- **BYOK Key Vault & Rate Limiter**: API keys default to tab-scoped `sessionStorage` (`localStorage` is explicit opt-in), mask in UI inputs, scrub from errors ([`keyVault.ts`](src/agent/keyVault.ts)), and enforce a client-side per-key token bucket (`100` req/min, burst `20` via hashed FNV-1a key fingerprints in [`rateLimiter.ts`](src/agent/rateLimiter.ts)).
- **Zod-Guarded AI & Import Boundaries**: Every AI schematic mutation passes [`circuitTools.ts`](src/agent/circuitTools.ts) Zod validation and waits for explicit **Apply Diff** confirmation; `.nexgate.json` imports and `#ckt=` payloads enforce a `2 MB` size cap, `500` aggregate nodes / `1,500` aggregate wires, recursive sub-circuit depth capped at 8, prototype-pollution key stripping, and node/pin/port graph integrity checks ([`security.ts`](src/utils/security.ts)).
- **XML-Escaped Exports & Origin-Checked Bridge**: SVG exports escape `< > & " '` ([`export.ts`](src/utils/export.ts)), `postMessage` validates `event.origin` against an explicit allowlist ([`appBridge.ts`](src/utils/appBridge.ts)), and production headers deploy strict CSP (`object-src 'none'; frame-ancestors 'none'`), `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff` ([`public/_headers`](public/_headers), [`vercel.json`](vercel.json)).

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo schematic edits |
| `R` / `Del` | Rotate selected component `90°` / Delete selection |
| `Space + Drag` or `Middle Mouse` | Pan infinite `20px` grid canvas |
| `Mouse Wheel` | Cursor-anchored zoom (`25%–300%`) |
| `A–Z` / `Space` (bound) | Toggle bound Switch or hold Push Button |
| `Ctrl + K` | Open fuzzy **Command & Component Palette** (`CommandPalette`) |
| `Ctrl + Shift + K` | Toggle **AI Agent** tab in Right Dock |
| `?` | Open Keyboard Shortcuts reference modal |

---

## Modular Directory Structure

```text
nexgate/
├── .github/workflows/ci.yml  # Automated Node 24 test, typecheck & production build CI
├── cloudflare.config.ts      # Cloudflare Workers asset binding & observability config
├── public/
│   ├── _headers              # Production CSP, X-Frame-Options, nosniff & Permissions-Policy
│   ├── manifest.webmanifest  # Offline PWA manifest (#08070C theme)
│   ├── pwa-icon.svg          # Crisp Violet-Obsidian vector PWA emblem
│   ├── sw.js                 # Service Worker offline asset & shell cache
│   ├── robots.txt & sitemap.xml # Search indexing metadata
│   └── nexgate-logo.png      # Custom NexGate brand wordmark
├── tests/
│   ├── securityAndRateLimiter.test.ts  # Built-in node:test security & rate-limiter suite
│   ├── phase8ScalingAndEngine.test.ts  # FlatPinBuffer Uint8Array & MinHeapEventQueue tests
│   ├── phase9UiAndPalette.test.ts      # Zod blueprint prefs & fuzzy CommandPalette tests
│   ├── phase10TimingAndErc.test.ts     # Nanosecond t_pd, setup/hold race, hazards & ERC tests
│   ├── phase11RomFaultTestbench.test.ts # ROM/LUT, Stuck-At faults & 1k-vector testbench tests
│   ├── m5Assignments.test.ts            # Assignment grading, share round-trips & 10k-vector limits
│   ├── m6HdlExport.test.ts              # Verilog/VHDL identifier and FPGA export tests
│   ├── m7PeripheralsFsmDebug.test.ts    # RGB, FSM synthesis & delta debugger tests
│   ├── m8InteropCollab.test.ts         # Logisim .circ, 4000-series & collaboration tests
│   ├── m9CockpitShowcase.test.ts       # Five cockpit modes & six showcase demos
│   ├── phase12AcademicAndOffline.test.ts # LaTeX/Verilog/VCD sanitization & Air-Gapped lock tests
│   ├── m1EngineAndRace.test.ts         # 520-gate performance, oscillation, race & 74xx regression gates
│   ├── v3AnalogMna.test.ts             # MNA analog solver, nonlinear SPICE models, Bode sweep & fault tests
│   └── v3MixedSignalAndCatalog.test.ts # Mixed-signal ADC/DAC bridge, 43 analog parts & Zod security tests
└── src/
    ├── agent/                # keyVault.ts · rateLimiter.ts · circuitTools.ts · providerClient.ts
    ├── components/           # LandingPage · Workspace · Toolbar · Sidebar · BottomPartsTray · LiveHdlPanel · RightStudioInspector · ResizeHandle · Canvas · CommandPalette · LogicAnalyzer · LogicConverter · AgentMenu · MemoryEditor · PinContextMenu · TestbenchModal · ExportModal · ShortcutsModal · AnalogSymbols · ErrorBoundary
    ├── data/                 # components.ts · analogCatalog.ts (43 analog/semi/meter parts) · icCatalog.ts (26 74xx ICs + 4000-series CMOS + memory) · timingSpecs.ts · presets.ts (6 DLD labs) · showcase.ts
    ├── engine/               # simulator.ts · analogMna.ts · analogModels.ts · mixedSignalBridge.ts · scheduler.ts · simRunner.ts · simWorker.ts · simWorkerCore.ts · simWorkerClient.ts · testbenchRunner.ts · netResolver.ts · timingCheck.ts · icEvaluator.ts · booleanParser.ts · synthesizer.ts
    ├── store/                # useCircuitStore.ts (Zustand + Zundo + Worker Epoch Sync + 7-Layout Switcher)
    ├── types/                # circuit.ts
    ├── utils/                # security.ts · academicExport.ts · offlineGuard.ts · layoutPrefs.ts · panelSizePrefs.ts · blueprintPrefs.ts · viewModePrefs.ts · fuzzySearch.ts · viewportCulling.ts · wireRouter.ts · subCircuit.ts · vaultStorage.ts · appBridge.ts · assignmentShare.ts · export.ts
    └── worker.ts             # Cloudflare Worker assignment validation & static asset fallback
```

---

## Local Development & Deployment

```bash
# Install dependencies
npm install

# Run local dev server (http://localhost:5173)
npm run dev
# Cloudflare RUM is omitted from the dev server to avoid local cross-origin console errors.

# Single-command verification gate (typecheck + all unit tests + production build)
npm run verify

# Run unit & scaling tests directly
npm test

# Deploy to Cloudflare Workers Static Assets
npm run deploy
```

The Worker uses the typed `bindings.assets()` binding to serve Vite-built static files through its fallback handler. Keep this binding configured when changing the Cloudflare Worker setup.

## Verification

The release gate is `npm run verify`, which runs strict TypeScript typechecking, the complete Node test suite, and the production SSR/client build. The verification suite currently contains 89 tests across 24 suites covering digital logic, SPICE/MNA analog & semiconductor models, mixed-signal bridges, bus propagation, sub-circuits, memory, assignment, HDL, peripherals, interoperability, UI, security, timing, export, PWA, and performance.

---

## Completed Delivery History

### Foundation Phases (0–12)
- [x] **Phase 0:** GitHub Repo, Vite + React + TS + Tailwind + Zustand + Zundo + Zod, Violet-Obsidian Landing Page & Workspace Shell
- [x] **Phase 1:** Infinite Canvas, `20px` Snap, Cursor-Anchored Zoom, Rotate (`R`), Delete (`Del`), 90° Orthogonal Wiring & Net Highlighting
- [x] **Phase 2:** 4-State (`0/1/Z/X`) Engine, 64-Iteration Oscillation Guard, Logic Gates, Key-Bound Switches, Clock & Saved Vault
- [x] **Phase 3:** 26 Datasheet-Verified 74xx TTL DIP ICs (`74LS00`–`74LS245`), Flip-Flops, Counters, Displays & 4-Bit Bus
- [x] **Phase 4:** 8-Channel `60fps` Logic Analyzer, Quine-McCluskey K-Map Solver & ELKjs Logic Converter
- [x] **Phase 5:** OpenCode-Style BYOK AI Circuit Agent with Zod Tool Validation & Diff Preview
- [x] **Phase 6:** Hierarchical Sub-Circuits, 6 Lab Presets, Dark/Clean Print PNG & SVG Export, Markdown Truth Tables & `lz-string` App Bridge
- [x] **Phase 7:** Full Security Audit, Client-Side Per-Key Rate Limiter, `?` Shortcuts Modal, CI Workflow, Cloudflare Workers Deployment & Launch
- [x] **Phase 8:** Web Worker Scaling Engine (`Uint8Array` pin buffers + Min-Heap event queue + `50k` event DoS cap), Camera Viewport Culling & `<40%` Zoom LOD, Isolated Panel Error Boundaries, `15s` IndexedDB Crash Auto-Recovery & `npm run verify` Gate
- [x] **Phase 9:** Progressive `[ LAB | RESEARCH ]` Disclosure Mode, live `[ VIEW: A | B ] ★` blueprint switcher with Zod-validated persistence, and the `Ctrl/Cmd+K` fuzzy command palette.
- [x] **Phase 10:** Authentic 74xx `$t_{pd}$` Datasheet Propagation Delays, Delta-Time Event Queue, Flip-Flop `$t_{su}/t_h$` Race Checker, Static-0/1 Glitch Detection, IEEE-1164 `1+0 -> X` Bus Contention ERC & `Δt` Oscilloscope Cursors
- [x] **Phase 11:** Programmable `ROM / LUT` Hex/Binary/CSV Editor (`MemoryEditor.tsx`, 64 KB cap), Right-Click `S-A-0` / `S-A-1` / `OPEN` Fault Injection (`PinContextMenu.tsx`), and Headless Web Worker JSON/CSV `TestbenchModal.tsx` Runner (`<= 10,000` cycles)
- [x] **Phase 12:** TeX-Escaped `CircuiTikZ` (`.tex`), IEEE-1364 Structural Verilog (`.v`), IEEE `.vcd` Waveform Exports, Offline Service Worker PWA Cache & 1-Click Air-Gapped Institutional Lock (`offlineGuard.ts`)

### Version 2.0 Milestones (M0–M10)
- [x] **M0 — Baseline:** Canvas workspace, 26 74xx ICs, logic analyzer, and BYOK AI agent.
- [x] **M1 — Event-Driven Engine:** Race-hardened 4-state scheduling, oscillation protection, and topological fast path.
- [x] **M2 — Multi-Bit Buses:** BUS4 metadata and four-state propagation through combine, split, and display blocks.
- [x] **M3 — Hierarchical Subcircuits:** Bounded nested custom ICs with fanout, sequential-state, and BUS4 preservation.
- [x] **M4 — Memory Blocks:** Configurable RAM/ROM and interactive memory editor.
- [x] **M5 — Test Vectors & Sharing:** Bounded testbench grading, assignment sharing, and Cloudflare Worker validation.
- [x] **M6 — HDL Exports:** Structural Verilog and VHDL-2008 generation with live previews.
- [x] **M7 — Peripherals & Debugging:** RGB LED, bounded FSM synthesis, and netlist delta-step diagnostics.
- [x] **M8 — Interoperability & Collaboration:** Bounded Logisim import, 4000-series CMOS parts, and same-browser snapshot sharing.
- [x] **M9 — Cockpit & Showcase:** Seven-layout workspace, command palette, and six pre-wired demonstrations.
- [x] **M10 — Release Documentation:** Updated architecture, security, verification, and deployment guidance.

### Version 3.0 Universal Circuit Milestones (M11–M15)
- [x] **M11 — MNA Analog Solver & Universal Component Library:** Crash-proof SPICE/MNA Newton-Raphson & Gear-2/Trapezoidal solver, 43 analog/semiconductor/linear-IC/instrument parts, coupled mixed-signal ADC/DAC bridges, AC Bode plot, and live telemetry.
- [x] **M12 — Full-Stack Copy, Metadata & AI Prompt Rebrand:** Universal Analog, Mixed-Signal & Digital copy across `index.html`, PWA manifest, LandingPage, Studio Workspace drawers/scopes/inspector/palette, and AI circuit assistant prompt with zero layout regression.
- [ ] **M13 — Pre-Wired Universal Analog & Mixed-Signal Showcase Suite:** Reserved (`IN_PROGRESS`).
- [ ] **M14 — Final Release Documentation & README.md Sync:** Reserved (`LOCKED`).
- [ ] **M15 — Electrical Data Table Generator (Voltage, Current, Power & Sweeps):** Reserved (`LOCKED`).

See the [master roadmap](./ROADMAP.md) for milestone acceptance criteria and verification records.

---

<div align="center">

Engineered by **Suraj Patro**

[![GitHub](https://img.shields.io/badge/GitHub-patro15064--png-181717?style=flat-square&logo=github)](https://github.com/patro15064-png)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Suraj_Patro-0A66C2?style=flat-square&logo=linkedin)](https://www.linkedin.com/in/suraj-patro-36188924b/)
[![Email](https://img.shields.io/badge/Email-patro15064%40gmail.com-A78BFA?style=flat-square&logo=gmail&logoColor=black)](mailto:patro15064@gmail.com)

</div>
