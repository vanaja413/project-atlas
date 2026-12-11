# Level 2 Engineering Answers

## 1. Black Box Design
I built a structured, persistent handover under `candidate/black-box/` combining `handover.json` (machine-readable schema separating `verifiedFacts`, `debunkedClaims`, and `nextActions` with exact file citations), `handover.md` (human- and LLM-ready summary), and `query.js` (a zero-dependency ES module CLI lookup tool). Separating verified limits from debunked claims prevents a fresh chat or teammate from repeating outdated assumptions while keeping citations directly traceable to shift logs and simulator source files.

## 2. Contradictions Caught
1. **Speed Cap Myth (`REC-02` & `05_shift_beta_contradiction.md`)**: Shift Beta claimed `speedScale` must never exceed `0.80`, whereas `REC-02`'s own simulator error message and `docs/API_AND_ROBOT.md` confirm the valid range is `[0.05, 1.0]`.
2. **Obsolete Barrier Clearance & Misdiagnosed Grasp Fault (`01_shift_alpha_log.md` & `05_shift_beta_contradiction.md`)**: `MC-412` upgraded `baffle_main` from `0.28 m` to `0.42 m` (invalidating Shift Alpha's `z = 0.36 m` clearance), and `06_raw_fault_trace.json` proved the Station A failure was transient `GRIPPER_SLIP_FAULT` at `dXY = 9.4 mm` rather than an IK solver error.

## 3. Optimization Hypothesis & Result
After saving `candidate/experiments/baseline_metrics.json`, I targeted the conservative `speedScale` caps (`0.85`/`0.75`/`0.60`) and excessive `0.16 m` hover offsets identified from the shift logs. Raising transit and lift `speedScale` to the legal `1.0` limit (and `0.9` on final descents) and tightening pre-grasp/pre-place hover clearance to `0.10 m` reduced aggregate `avgSimTime` from **10.6273s to 10.2502s (-3.55%)** across all 12 benchmark runs (including `efficiency_corridor` dropping from **10.0909s to 9.6955s** and `soak_test_fault` from **14.8732s to 14.3916s**).

## 4. Trade-Offs & Continuity
Increasing approach/transit velocity to `speedScale = 1.0` and lowering hover offsets to `0.10 m` reduces vertical margin above low surface fixtures during rapid descent, which we mitigate by keeping `0.9` speed on final linear descents and validating every segment with `checkCollision({ fromJoints, toJoints }, { safetyMargin: 0.002 })`. Running `node candidate/black-box/query.js` gives a fresh chat complete workcell state, debunked traps, and verified limits in under a second without reading the raw logs.
