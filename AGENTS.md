# NexGate — Persistent Agent Operating Rules & Engineering Constraints

This repository is governed by the **NexGate PRD** and strict engineering/security rules. Every coding agent working in this repository MUST follow these rules on every turn.

## 1. Single Source of Truth & Synced Documentation
- **Strict Modular Architecture**: Never dump simulation logic, IC pinout definitions, instruments, or AI agent logic into `src/App.tsx`. Maintain clean separation across `src/types/`, `src/store/`, `src/data/`, `src/engine/`, `src/agent/`, `src/utils/`, and `src/components/`.
- **Synced Docs**: Update `README.md` and `ROADMAP.md` after every completed phase so architecture, features, setup, security controls, and phase checklist stay accurate.
- **Craftable AI Compatibility**: Keep the Vite + React + TypeScript + Tailwind project structure clean, standard, and importable/publishable via Craftable AI.

## 2. Strict Phase-by-Phase Execution
- Execute **strictly one phase at a time** when instructed. Never build ahead of the requested phase, and never break or rewrite unrelated working modules from earlier phases.
- Verify every Must-Pass Acceptance Criterion in a real browser before marking a phase complete.

## 3. Zero Hallucinations & Tool Verification
- Never guess library APIs, 74xx IC pinouts, or file paths. Verify package APIs against installed code/docs and verify live UI rendering and console output in a real browser.
- Never claim a build, typecheck, or feature works without running and observing the actual command/browser result.

## 4. Violet-Obsidian Flat EDA Design System (Mandatory)
Inspired by Linear and KiCad. **Strictly forbidden**: CSS gradients, glassmorphism/backdrop blur, heavy drop shadows, neon outer glows, and pill-shaped containers (maximum `border-radius` is `2px`).
- **Canvas / Void Background**: `#08070C`
- **Dot Grid**: `#1E1B2E` (20px x 20px snap grid)
- **Panel / Toolbar Surface**: `#0E0D15`
- **Hover / Elevated Surface**: `#181624`
- **Hairline Borders**: `#231F35` / `#3B3558` (1px solid)
- **Primary / Muted Text**: `#F0EEF6` / `#8A84A3`
- **Logic HIGH (1) & Accent**: `#A78BFA` / `#8B5CF6`
- **Logic LOW (0)**: `#2E2A42`
- **Typography**: `Instrument Sans` (UI labels) and `JetBrains Mono` with tabular numerals (`tabular-nums`) for coordinates, Hz readouts, DIP pin numbers, truth tables, and waveform timestamps.

## 5. Mandatory Security Controls (Day 1 Through Launch)
- **Zero Code Execution (`eval`)**: Zero `eval()`, `new Function()`, or dynamic `<script>` injection anywhere. Boolean parsing must use a safe recursive-descent parser accepting only strict tokens (`A-Z`, `0`, `1`, `+`, `*`, `'`, `!`, `(`, `)`).
- **BYOK API Key Security**: Keys live in `sessionStorage` by default (opt-in only for `localStorage`), masked in inputs (`type="password"`), stripped from all error messages/logs/exports/URLs, never sent to any third-party backend, and cleared immediately on Disconnect Key.
- **AI Agent Tool Safety**: All AI tool calls pass through strict Zod schemas in `src/agent/circuitTools.ts` validating IC types, pin IDs, and bounds before touching state. Declarative JSON actions only, requiring explicit user Apply confirmation.
- **Malicious `.json` Import & Prototype Pollution**: Enforce a 2 MB file cap, max 500 nodes / 1,500 wires, Zod schema validation, and recursive stripping of `__proto__`, `constructor`, and `prototype` keys on all imported files and URL-hash payloads.
- **XSS & SVG Export Injection**: Render all user strings as escaped React text (zero `dangerouslySetInnerHTML` or `innerHTML`). XML-escape (`<`, `>`, `&`, `"`, `'`) all dynamic text before generating downloadable `.svg` files.
- **Simulation DoS Guard**: Enforce a 64-iteration max propagation depth per tick in `src/engine/simulator.ts`. Unstable loops trigger an amber `OSCILLATION DETECTED` badge instead of hanging the tab.
- **Interlinked App (`postMessage`) Security**: Validate `event.origin` against an explicit allowlist and validate incoming payloads with Zod.
- **Production Build & Headers**: Keep `build.sourcemap: false` and `esbuild.drop: ['console', 'debugger']` in `vite.config.ts`. Deploy strict CSP (`object-src 'none'; frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `rel="noopener noreferrer"` on all external links.

## 6. End-of-Phase Delivery Protocol
After completing any phase:
1. Run `npx tsc --noEmit` and `npm run build` and verify zero TypeScript, build, or browser console errors.
2. Update `README.md` and `ROADMAP.md`, then commit and push the passing phase to GitHub (`patro15064-png/nexgate`).
3. Explain what was built and verified in plain English.
4. Start the dev server and provide `http://localhost:5173` (or a temporary public tunnel if requested).
