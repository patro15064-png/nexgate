# NexGate — Digital Logic & 74xx TTL Simulator

Browser-native hardware EDA workbench for university Digital Logic Design (DLD) labs. Built with a flat **Violet-Obsidian** engineering aesthetic, modular TypeScript architecture, and strict client-side security controls.

- **Creator:** Suraj Patro — [Gmail](mailto:patro15064@gmail.com) | [GitHub](https://github.com/patro15064-png) | [LinkedIn](https://www.linkedin.com/in/suraj-patro-36188924b/)
- **Repository:** `https://github.com/patro15064-png/nexgate`
- **Live App (Cloudflare Workers):** `https://nexgate.patro15064.workers.dev`
- **Current Status:** Phase 7 Complete & Live on Cloudflare Workers (Full Security Audit, Bounded Safe Boolean Parser, Sub-Circuit & Bridge Integrity Guards, Client-Side Per-Key BYOK Rate Limiter, `?` Keyboard Shortcuts Modal, Zero-Vulnerability `npm audit`, Craftable AI Readiness & Workers Static Assets Deployment)

---

## Core Tech Stack
- **Frontend & Layout:** Vite, React, TypeScript, Tailwind CSS, ELKjs (`elk.bundled.js`)
- **State & History:** Zustand + Zundo
- **Validation & Security:** Zod, `lz-string`, prototype-pollution sanitization, XML-escaped exports, origin allowlist bridge, strict CSP headers
- **Rendering:** HTML5 2D Canvas (`PredictiveArcCanvas`) + SVG Schematic Engine

## Modular Architecture

```text
nexgate/
├── AGENTS.md                 # Persistent engineering & security rules
├── README.md                 # Synced project overview, setup & changelog
├── ROADMAP.md                # Phased implementation tracker (Phases 0–7)
├── cloudflare.config.ts      # Cloudflare Workers Static Assets & observability config
├── vercel.json               # Production CSP & HTTP security headers
├── public/_headers           # Static host & Workers Assets CSP & HTTP security headers
└── src/
    ├── types/circuit.ts      # Core TypeScript interfaces
    ├── store/useCircuitStore.ts # Zustand + Zundo state & history store
    ├── data/
    │   ├── components.ts     # Base gates, I/O catalog, SUB_CIRCUIT dims & 20px grid rotation math
    │   ├── icCatalog.ts      # 26 datasheet-verified 74xx DIP ICs, Flip-Flops, Plexers & Displays
    │   └── presets.ts        # 6 pre-wired DLD lab circuits (Full Adder, 74LS83/90+48/73N/194/85)
    ├── engine/
    │   ├── simulator.ts      # Two-phase delta-cycle & recursive Sub-Circuit evaluator (64-iter guard)
    │   ├── icEvaluator.ts    # 74xx combinational, edge-triggered & 4-bit bus evaluator
    │   ├── booleanParser.ts  # Safe recursive-descent Boolean parser (no eval)
    │   └── synthesizer.ts    # Quine-McCluskey simplifier, 2-4 var K-Map & ELKjs auto-wiring
    ├── agent/
    │   ├── keyVault.ts       # Ephemeral BYOK key manager (sessionStorage + opt-in localStorage + redaction)
    │   ├── rateLimiter.ts    # Client-side per-API-key token bucket rate limiter (100/min, burst 20)
    │   ├── circuitTools.ts   # Zod-validated declarative actions, pin/bounds checker & Diff compiler
    │   └── providerClient.ts # Direct HTTPS provider adapters (OpenAI, Anthropic, Gemini, OpenRouter)
    ├── utils/
    │   ├── security.ts       # Prototype-pollution & XML escaping guards
    │   ├── wireRouter.ts     # 90° orthogonal router, junction dots & BFS net finder
    │   ├── subCircuit.ts     # Hierarchical Sub-Circuit pack/unpack & port boundary mapper
    │   ├── vaultStorage.ts   # Saved Circuits Vault adapter
    │   ├── appBridge.ts      # lz-string shareable URL & origin-checked postMessage bridge
    │   └── export.ts         # Auto-cropped Dark/Print PNG/SVG & Markdown Truth Table exporter
    └── components/
        ├── LandingPage.tsx   # PredictiveArc violet canvas, sliding pages, pop-in/typewriter & creator links
        ├── Workspace.tsx     # Option 2 EDA layout (Toolbar, Activity Rail+Drawer, Canvas+Bottom Scope, Right Dock)
        ├── Toolbar.tsx       # Compact 44px top bar (editable circuitName, Undo/Redo/Rotate/Del, Run/Step/CLK, VCC/GND, Save)
        ├── Sidebar.tsx       # 44px vertical Activity Rail + 224px collapsible drawer (Parts accordion, 6 Labs, Vault, AI/Export triggers)
        ├── GateSymbol.tsx    # Vector gate/I/O schematic symbols & interactive pins
        ├── DipIcRenderer.tsx # Pin-accurate DIP-14/16/20 package & VCC/GND status badge
        ├── Phase3Blocks.tsx  # Discrete Flip-Flops, 7-Segment, Hex Display, MUX/DEMUX, Bus & Sub-Circuit UI
        ├── Instruments.tsx   # Dedicated 320px/440px Right Dock (LOGIC CONV / KMAP & AI AGENT tabs)
        ├── LogicAnalyzer.tsx # Collapsible 156px full-width bottom 8-CH 60fps waveform oscilloscope drawer
        ├── LogicConverter.tsx# Circuit scanner, interactive 0/1/X table, K-Map & ELKjs circuit builder
        ├── AgentMenu.tsx     # Embedded OpenCode-style BYOK AI chat session & inline Plan Diff Apply/Reject card
        ├── ExportModal.tsx   # Dark Studio / Clean Print PNG/SVG preview, Truth Table & Share URL modal
        ├── ShortcutsModal.tsx# `?` Keyboard Shortcuts reference modal
        └── Canvas.tsx        # Infinite pan/zoom SVG canvas, marquee drag-select, Pack IC HUD & 90° routing
```

## Security Controls (Enforced From Day 1)
- Zero `eval()`, `new Function()`, or `dangerouslySetInnerHTML`.
- Bounded safe recursive-descent Boolean parser (`512`-char & `64`-depth DoS guards).
- Client-side per-key token-bucket rate limiter (`rateLimiter.ts`, `100 req/min`, burst `20`, hashed key fingerprints).
- Production builds strip `console`/`debugger` and disable sourcemaps (`build.sourcemap: false`).
- Strict CSP (`object-src 'none'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `rel="noopener noreferrer"` on external links.
- Prototype-pollution key stripping (`__proto__`, `constructor`, `prototype`), `2 MB` import cap, graph/sub-circuit integrity validation, and XML escaping helpers in `src/utils/security.ts`.

## Local Development

```bash
npm install
npm run dev
```

Type-check, tests, and production build:

```bash
npm test
npx tsc --noEmit
npm run build
npm run deploy   # Deploy to Cloudflare Workers via cf CLI
```

## Phase Checklist
- [x] **Phase 0:** GitHub Repo, Vite + React + TS + Tailwind + Zustand + Zundo + Zod, Violet-Obsidian Landing Page & 4-Panel Workspace Shell
- [x] **Phase 1:** Infinite Canvas, 20px Snap, Cursor-Accurate Zoom Dragging, Rotate (`R`), Delete (`Del`), Orthogonal 90° Wiring, Junction Dots, Net Highlighting & Pin Hover Tooltips
- [x] **Phase 2:** 4-State (`0/1/Z/X`) Engine, 64-Iteration Cycle Guard, Basic/3-In/4-In Gates, Buffers & Pulls, Key-Bound Switches, Push Button, 4-Bit DIP Switch, Adjustable Hz Clock, Undo/Redo & Saved Circuits Vault (`.nexgate.json` + IndexedDB/localStorage)
- [x] **Phase 3:** Pin-Accurate 74xx TTL DIP ICs (`74LS00`–`74LS245`), Discrete Flip-Flops, Counters, Comparators, Encoders, 7-Segment/Hex Displays & 4-Bit Bus Components
- [x] **Phase 4:** 8-Channel Logic Analyzer, K-Map Solver & Bidirectional Logic Converter
- [x] **Phase 5:** OpenCode-Style BYOK AI Circuit Agent
- [x] **Phase 6:** Sub-Circuits, 6 Lab Presets, Clean Print Export & Interlinked App Bridge
- [x] **Phase 7:** Full Security Hardening, Client-Side BYOK Rate Limiter, `?` Shortcuts Modal, Craftable AI Readiness & Launch
