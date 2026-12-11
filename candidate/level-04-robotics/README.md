# Level 4 — Integrated Robotic Welding System

Complete deliverables for **PROJECT ATLAS — Integrated Robotic Welding System** (`FANUC R-30iB Plus` + `Linear Track PLC` + `Migatronic Sigma Anybus` + `Raspberry Pi CLI`).

## Deliverables
- `task-01-capability-discovery.md` — Device capability inventory & limitations with citations to all 5 manufacturer manuals (`01`–`05`).
- `task-02-architecture.md` & `architecture-diagram.svg` — Hardware, protocol, 24V electrical isolation/E-Stop circuit, ownership split, and alternative architecture trade-offs.
- `task-03-abstraction-pseudocode.md` — Unified `WorkcellController` interface, dual FANUC adapters (`socket` vs `eip`), and command/feedback weld-cycle pseudocode.
- `cli.js`, `adapters.js`, `workcell_sim.js` — Runnable zero-dependency Raspberry Pi CLI & workcell simulator.
- `out/weld_cycle_trace.jsonl` & `out/fault_trace.jsonl` — Captured Station A -> Station B cycle trace and mid-seam `E04_ARC_LOSS` emergency abort trace.
- `task-05-conclusion.md` — Engineering conclusion, assumptions vs. documented capabilities, and real-hardware deployment checklist.

## Quick Start
```bash
node candidate/level-04-robotics/cli.js --adapter socket
node candidate/level-04-robotics/cli.js --adapter eip --fault arc_loss
```