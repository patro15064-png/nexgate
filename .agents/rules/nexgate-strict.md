---
trigger: always_on
---
# NexGate v3.0 Strict Execution, Crash-Prevention & UI-Freeze Guardrails

1. Codebase Audit & PRD Self-Correction First: Inspect actual files in src/, ROADMAP.md, README.md, and package.json before writing code. Verify existing completed phases with npx tsc --noEmit and npm test. If any file path, interface, or scope assumption in PRD.md contradicts the actual repository progress, update PRD.md directly to match ground truth before planning or coding.
2. Strict UI Layout & Theme Harmony: Do NOT modify cockpit grid geometry, toolbar heights, or CSS layout structure. Every new analog/semiconductor symbol, pin stub, rotation/flip behavior, and Properties inspector parameter must inherit the existing Violet-Obsidian theme tokens, vector stroke style, grid snap, and schematic interaction patterns so new components look and feel native to NexGate.
3. Upgrade & Unify Existing Components: Before creating duplicate parts, inspect existing Switch, Clock, LED, Probe, and Wire models in src/ and upgrade them to support continuous electrical parameters (V_f, I_max, R_on/R_off, rise/fall edge time) seamlessly alongside 4-state digital logic.
4. PhD-Grade SPICE-Accurate & Crash-Proof MNA Solver:
   - Inject minimum conductance to ground (Gmin = 1e-12 S) and implement source-stepping fallback so floating subcircuits, capacitive cutsets, and high-gain feedback loops always converge.
   - Detect parallel ideal voltage sources or zero-resistance inductor loops before LU factorization and surface a clean non-crashing ERC warning badge instead of throwing NaN/Infinity.
   - Implement full non-linear companion models (Shockley diode with breakdown/junction capacitance, Ebers-Moll + Early-effect BJT, Shichman-Hodges Level-1/2 MOSFET with channel-length modulation, finite-GBW/slew-rate Op-Amp) with Newton-Raphson voltage limiting (pnjlim) and bounded <= 16ms frame budgets.
5. Seamless Mixed-Signal Sync: Analog nets and 4-state digital nets (0, 1, X, Z) must bridge cleanly via configurable logic-threshold ADC/DAC interface nodes (e.g., V_IL = 0.8V, V_IH = 2.0V for 5V TTL / 3.3V CMOS / Schmitt hysteresis) without corrupting existing digital-only schematics.
6. Global DLD-to-Universal Copy Synchronization: Replace every string in frontend UI, HTML meta tags, Cloudflare Workers, and AI system prompts that limits NexGate solely to Digital Logic Design with inclusive messaging covering both Digital Logic and General Electrical/Analog/Semiconductor circuits.
7. Mandatory Verification Loop Before Unlocking Next Milestone:
   - Pass all unit/truth-table/nodal-analysis tests (npm test) and TypeScript strict checks (npx tsc --noEmit).
   - Launch the live app in the Antigravity Chrome Browser Subagent, physically build and simulate both an analog/semiconductor circuit and an existing digital showcase circuit, verify zero console errors or NaN states, and generate a Walkthrough/Screenshot Artifact.
   - Update ROADMAP.md (DONE for Milestone N, IN_PROGRESS for Milestone N+1) only after verification passes.
