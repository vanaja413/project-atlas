# ATLAS-6R Shift Handover Black Box

## Verified Facts & Limits
- **[VF-01] Tool & Module Geometry**: Wrist-to-TCP offset dTool = 0.14 m; EM-01 height = 0.08 m (requires >= 0.04 m half-height OBB clearance above obstacle tops); safe release height <= 45 mm above destination surface. *(Sources: 01_shift_alpha_log.md, packages/robot-model/index.js, packages/collision-engine/index.js)*
- **[VF-02] Valid Speed Envelope**: Legal speedScale range is [0.05, 1.0]. Setting speedScale = 1.0 is valid and deterministic. *(Sources: 02_experiment_speed_cap.json, docs/API_AND_ROBOT.md)*
- **[VF-03] IK Branch Continuity**: Always pass { seedJoints: prevJoints } to solveIK(); analytical branches are sorted by joint-space distance, eliminating ~180 deg J4/J6 wrist flips and saving ~1.1 rad. *(Sources: 03_experiment_ik_flip.md, packages/kinematics/index.js)*
- **[VF-04] Upgraded Workcell & Faults (MC-412)**: Central barrier upgraded to 0.42 m height; Station B shifted +40 mm along +Y; bounded sensor noise active (<= 12 mm, inside 32 mm graspRadiusXY); transient GRIPPER_SLIP_FAULT occurs on first grasp attempt and recovers cleanly via inspectGripper() -> openGripper() -> retry closeGripper(). *(Sources: 04_maintenance_change_order.txt, 06_raw_fault_trace.json, packages/robot-model/index.js)*

## Debunked / Outdated Claims (Do Not Repeat)
- **[DC-01 - OUTDATED]**: "Lifting TCP to z = 0.36 m clears any central barrier." -> **Truth**: MC-412 replaced the 0.28 m baffle_main with a 0.42 m barrier; z = 0.36 m collides with the carried module. *(Sources: 01_shift_alpha_log.md, 04_maintenance_change_order.txt)*
- **[DC-02 - FALSE]**: "Never exceed speedScale = 0.80 or the simulator rejects commands." -> **Truth**: REC-02 tested 1.2 (which failed), and the simulator error explicitly states valid range is [0.05, 1]. *(Sources: 02_experiment_speed_cap.json, 05_shift_beta_contradiction.md)*
- **[DC-03 - MISDIAGNOSED]**: "Station A grasp failures are caused by IK inaccuracy and require rewriting packages/kinematics/index.js." -> **Truth**: REC-06 trace proves IK achieved dXY = 9.4 mm (well inside 32 mm graspRadiusXY); the real failure was transient GRIPPER_SLIP_FAULT. *(Sources: 05_shift_beta_contradiction.md, 06_raw_fault_trace.json)*

## Action Checklist for Next Engineer
1. Keep packages/ and scenarios/public/ unmodified.
2. Use speedScale = 1.0 for transit and seedJoints = currentJoints for all IK calls.
3. Validate every joint segment via checkCollision({ fromJoints, toJoints }) to handle raised barriers, tall pillars, and overhead ducts.
4. Always verify closeGripper() + inspectGripper() and retry on GRIPPER_SLIP_FAULT.
