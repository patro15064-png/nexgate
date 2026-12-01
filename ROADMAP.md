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

## Phase 2 — Engine, Gates & Saved Vault (`PENDING`)
- [ ] Propagation loop in `src/engine/simulator.ts` (Run/Pause/Step, multi-state logic, 64-iteration cycle guard & oscillation detection)
- [ ] Basic gates (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR` 2/3-input, `VCC`, `GND`)
- [ ] Key-bound switches (`A–Z`, `Space`), adjustable Hz Clock, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`)
- [ ] Saved Circuits Vault (IndexedDB/localStorage save, rename, delete, click-to-open + `.nexgate.json` export/import)

## Phase 3 — 74xx TTL ICs & Bus (`PENDING`)
- [ ] `DipIcRenderer.tsx` (DIP-14/16 notch, counter-clockwise pins, optional Require VCC/GND badge)
- [ ] ICs: `74LS00`, `74LS02`, `74LS04`, `74LS08`, `74LS32`, `74LS73N`, `74LS74`, `74LS47D` + 7-Segment Display, `74LS83`, `74LS138`, `74LS151`, `4x1 MUX`, 4-bit Hex/Dec Display, 4-bit Bus Splitter/Combiner

## Phase 4 — Virtual Instruments (`PENDING`)
- [ ] 8-Channel Logic Analyzer (60fps scrolling square waves, CH1–CH8 color probes, pause/scroll, time-scale zoom, hover cursor)
- [ ] Bidirectional Logic Converter (auto-scan switches/probes into Truth Table + SOP/POS, interactive cells, Quine-McCluskey simplifier, K-Map / ELKjs auto-wired Build Gate & Build NAND-Only circuits)

## Phase 5 — BYOK AI Circuit Agent (`PENDING`)
- [ ] OpenCode-style `AgentMenu.tsx` gated behind user-supplied API key (OpenAI / Anthropic / Gemini / OpenRouter)
- [ ] Ephemeral `keyVault.ts`, slash commands (`/build`, `/debug`, `/explain`, `/optimize`), Zod-validated `circuitTools.ts`, Plan & Diff Preview (Apply / Reject)

## Phase 6 — Sub-Circuits, Presets & Bridge (`PENDING`)
- [ ] Drag-select & Pack into Sub-Circuit
- [ ] 6 pre-wired DLD Lab Presets
- [ ] Export Modal (Dark Studio & Clean Print auto-cropped PNG/SVG + Markdown Truth Table)
- [ ] Interlinked App Bridge (`lz-string` shareable URLs + origin-checked `postMessage` API)

## Phase 7 — Security Hardening, Craftable & Launch (`PENDING`)
- [ ] Full security audit (`security.ts`, safe Boolean parser, prototype-pollution guards, XML-escaped SVG export, `npm audit`)
- [ ] `?` Shortcuts modal, Lighthouse & SecurityHeaders verification, Craftable AI import readiness, and final `README.md` sync
