---
trigger: always_on
---
# NexGate Strict Execution & Anti-Hallucination Guardrails

1. Codebase Grounding First: Read actual files in src/ and package.json before referencing types, hooks, wire models, simulation loops, or IC definitions. Never invent internal functions, props, or unapproved npm packages.
2. Strict Sequential Milestone Gating: Work on only ONE milestone at a time. Milestone N+1 stays LOCKED until 100% of Milestone N's Gate Acceptance Criteria pass both automated tests and live Chrome Browser Subagent verification.
3. Zero Stubs, Mocks, or TODOs: Every gate, pin, state transition, and UI control must be completely functional. Placeholder comments (// TODO, // implement later) or hardcoded mock outputs are strictly forbidden.
4. 4-State Logic Integrity (0, 1, X, Z): Every component and bus must strictly enforce 4-state net resolution:
   - 1 + 0 -> X (Bus Contention)
   - 1 + Z -> 1
   - 0 + Z -> 0
   - All drivers Z -> Z
   - Any X input affecting a non-masked output propagates deterministic X.
5. Single-Screen Cockpit Discipline: Never introduce blocking full-screen modals that hide the schematic canvas during simulation or debugging. All tools (Logic Analyzer, Hex Editor, K-Map/FSM Synthesizer, HDL Viewer, Test Runner, AI Agent) must dock cleanly into the unified single-screen workspace zones.
6. Mandatory Verification Loop Before Unlocking Next Milestone:
   - Pass all unit/truth-table tests (npm test) and TypeScript strict checks (npx tsc --noEmit).
   - Launch the live app in the Antigravity Chrome Browser Subagent, physically build and simulate a test circuit on the canvas using the new feature, verify zero console errors, and generate a Walkthrough/Screenshot Artifact.
   - Update ROADMAP.md (DONE for Milestone N, IN_PROGRESS for Milestone N+1) only after verification passes.
7. Final README.md Synchronization: Upon completing M1–M9, execute Milestone 10 to rewrite the repository root README.md so every feature, architecture diagram, view mode, shortcut, and showcase circuit is visibly documented.
