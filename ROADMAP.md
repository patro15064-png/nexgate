# NexGate Engineering Roadmap

Track of phased delivery for **NexGate — Digital Logic & 74xx TTL Simulator**.
Each phase is implemented, verified (`npx tsc --noEmit`, `npm run build`, live browser verification), and synced with `README.md` before moving to the next.

---

## Phase 0 — Repo & Baseline (`COMPLETE`)
- [x] Create GitHub repository `patro15064-png/nexgate`
- [x] Scaffold Vite + React + TypeScript + Tailwind + Zustand + Zundo + Zod
- [x] Configure Violet-Obsidian flat EDA theme (`#08070C`, `#0E0D15`, `#181624`, `#1E1B2E`, `#231F35`, `#A78BFA`, `#2E2A42`, max `2px` radius)
- [x] Create modular `src/` architecture, `AGENTS.md`, `README.md`, `ROADMAP.md`, and security headers (`vercel.json` / `public/_headers`)
- [x] Port `LandingPage.tsx` (with `PredictiveArcCanvas`, interactive `74LS00` DIP-14 preview, feature grid, comparison table, 4-step workflow bar, and creator links) and 4-panel `Workspace.tsx` shell
- [x] Verify `npx tsc --noEmit`, `npm run build`, and push to GitHub (`patro15064-png/nexgate`)

## Phase 1 — Canvas & Wiring (`COMPLETE`)
- [x] Infinite pan (middle-mouse / Space+drag), wheel/pinch zoom, 20px grid snap
- [x] Live X/Y/ZOOM coordinate bar
- [x] Drag-and-drop placement, rotate (`R`), delete (`Delete`)
- [x] Orthogonal 90° wire routing with junction dots, electrical net highlighting, and pin hover tooltips

## Phase 2 — Engine, Gates, NI Multisim I/O & Saved Vault (`COMPLETE`)
- [x] Propagation loop in `src/engine/simulator.ts` (Run/Pause/Step, 4-state `0/1/Z/X`, bus contention & pull-up/down resolution, 64-iteration cycle guard & amber `OSCILLATION DETECTED` badge)
- [x] Full basic gates (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR` 2/3-input + 4-input `AND4`/`OR4`/`NAND4`/`NOR4`), `BUFFER`, `TRI_BUF`, `VCC`, `GND`, `PULL_UP`, `PULL_DOWN`
- [x] Interactive NI Multisim I/O & Indicators: key-bound `SWITCH` (`A–Z`, `Space`), momentary `PUSH_BTN`, 4-bit `DIP_SW4`, adjustable Hz `CLK`, `PROBE`, `LED_BAR4`
- [x] Undo/Redo (`Ctrl+Z` / `Ctrl+Y`) via Zundo
- [x] Saved Circuits Vault (IndexedDB/localStorage save, rename, delete, click-to-open + `.nexgate.json` export/import with Zod & prototype-pollution validation)

## Phase 3 — 74xx TTL ICs, Flip-Flops, Counters & Bus (`COMPLETE`)
- [x] `DipIcRenderer.tsx` (DIP-14/16/20 notch, counter-clockwise pins, optional Require VCC/GND badge + Toolbar `VCC/GND: STRICT/AUTO` toggle)
- [x] Discrete Flip-Flops & Latches (`SR_LATCH`, `D_FF`, `JK_FF`, `T_FF` with `PRE`/`CLR`)
- [x] Core & NI Multisim 74xx TTL ICs: `74LS00`, `74LS02`, `74LS04`, `74LS08`, `74LS10`, `74LS20`, `74LS32`, `74LS47D`, `74LS48`, `74LS73N`, `74LS74`, `74LS83`, `74LS85`, `74LS86`, `74LS90`, `74LS93`, `74LS138`, `74LS139`, `74LS148`, `74LS151`, `74LS153`, `74LS157`, `74LS161`, `74LS193`, `74LS194`, `74LS245`
- [x] Displays, Plexers & Bus: `7-Segment Display` (toggleable `CA`/`CC`), `4x1 MUX`, `1x4 DEMUX`, `1x8 DEMUX`, `4-bit Hex/Dec Display`, `4-bit Bus Splitter/Combiner`

## Phase 4 — Virtual Instruments (`COMPLETE`)
- [x] 8-Channel Logic Analyzer (60fps scrolling square waves, CH1–CH8 color probes, pause/scroll, time-scale zoom, hover cursor)
- [x] Bidirectional Logic Converter (auto-scan switches/probes into Truth Table + SOP/POS, interactive cells, Quine-McCluskey simplifier, K-Map / ELKjs auto-wired Build Gate & Build NAND-Only circuits)

## Phase 5 — BYOK AI Circuit Agent (`COMPLETE`)
- [x] OpenCode-style `AgentMenu.tsx` gated behind user-supplied API key (OpenAI / Anthropic / Gemini / OpenRouter)
- [x] Ephemeral `keyVault.ts`, slash commands (`/build`, `/debug`, `/explain`, `/optimize`), Zod-validated `circuitTools.ts`, Plan & Diff Preview (Apply / Reject)

## Phase 6 — Sub-Circuits, Presets & Bridge (`COMPLETE`)
- [x] Drag-select & Pack into Sub-Circuit
- [x] 6 pre-wired DLD Lab Presets
- [x] Export Modal (Dark Studio & Clean Print auto-cropped PNG/SVG + Markdown Truth Table)
- [x] Interlinked App Bridge (`lz-string` shareable URLs + origin-checked `postMessage` API)

## Phase 7 — Security Hardening, Craftable & Launch (`COMPLETE`)
- [x] Full security audit (`security.ts`, bounded safe Boolean parser, prototype-pollution & graph-integrity guards, XML-escaped SVG export, `npm audit`, client-side per-API-key BYOK rate limiter)
- [x] `?` Shortcuts modal, SecurityHeaders verification, Craftable AI import readiness, `node --test` security suite, and final `README.md` sync

---

## PRD Part 2: PhD Research, Scaling & Dual-Mode EDA (Phases 8–12)

## Phase 8 — Invisible Scaling Engine, Viewport Culling & Reliability Gates (`COMPLETE`)
- [x] Web Worker off-thread netlist evaluator (`src/engine/simWorker.ts`, `simWorkerCore.ts`, `simWorkerClient.ts`) with `Uint8Array` flat pin buffers, `MinHeapEventQueue`, and `50,000` event DoS cap
- [x] Camera viewport culling (`src/utils/viewportCulling.ts` + `Canvas.tsx`) and `<40%` zoom LOD rendering (`GateSymbol.tsx`)
- [x] Isolated panel React `ErrorBoundary.tsx` (`Canvas`, `LogicAnalyzer`, `Instruments`) + 15-second IndexedDB crash auto-recovery snapshot (`vaultStorage.ts` + `Workspace.tsx`)
- [x] `npm run verify` gate (`tsc --noEmit && node --test ... && vite build`) + Phase 8 unit tests (`tests/phase8ScalingAndEngine.test.ts`)

## Phase 9 — `LAB | RESEARCH` UI, Blueprint Switcher & Palette (`COMPLETE`)
- [x] `[ LAB | RESEARCH ]` segmented progressive-disclosure toggle (zero research clutter in `LAB` mode)
- [x] Live `[ VIEW: A | B ] ★` top-bar workspace blueprint switcher + Zod-validated `nexgate_preferred_blueprint` persistence
- [x] `Ctrl/Cmd+K` fuzzy `CommandPalette.tsx` (components, 74xx ICs, mode/blueprint switches, simulation & AI slash commands) + `tests/phase9UiAndPalette.test.ts`

## Phase 10 — Nanosecond Timing & IEEE-1164 ERC (`COMPLETE`)
- [x] Authentic 74xx datasheet `$t_{pd}$` rise/fall delays (`timingSpecs.ts`) & delta-time event queue (`simulator.ts`)
- [x] Flip-flop `$t_{su}/t_h$` setup/hold violation checker (`timingCheck.ts`), 4-state bus contention `netResolver.ts` ERC (`1+0 -> X`), static-0/static-1 glitch detection, and `Δt` oscilloscope cursors (`tests/phase10TimingAndErc.test.ts`)

## Phase 11 — ROM/LUT, Stuck-At Faults & Headless Testbench (`COMPLETE`)
- [x] Configurable programmable ROM/LUT hex & binary editor (`MemoryEditor.tsx`, `16x4`–`256x8`, CSV import) capped at `64 KB`
- [x] Right-click pin fault injection (`PinContextMenu.tsx`: `S-A-0`, `S-A-1`, `Open (Z)`) with inline Canvas overlays (gated behind `RESEARCH` mode)
- [x] Deterministic JSON/CSV headless `TestbenchModal.tsx` runner (`testbenchRunner.ts`) executing up to `10,000` vectors inside Web Worker (`tests/phase11RomFaultTestbench.test.ts`)

## Phase 12 — Academic Exports (LaTeX/VCD/Verilog) & Air-Gapped PWA (`COMPLETE`)
- [x] TeX-escaped `CircuiTikZ` (`.tex`), IEEE-1364 structural Verilog (`.v`), and IEEE `.vcd` waveform exports (`academicExport.ts`, `ExportModal.tsx`, `LogicAnalyzer.tsx`)
- [x] Service Worker offline PWA cache (`public/sw.js`, `manifest.webmanifest`) + 1-click Air-Gapped Local Lock (`offlineGuard.ts`, `Toolbar.tsx`, `providerClient.ts`, `appBridge.ts`) and final security audit (`tests/phase12AcademicAndOffline.test.ts`)
