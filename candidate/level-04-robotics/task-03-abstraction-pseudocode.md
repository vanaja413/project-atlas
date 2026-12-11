# Task 3 — Unified Control Abstraction & Pseudocode

## 1. Unified Control Interface (`WorkcellController`)
| Operation | Inputs (Units) | Outputs / Feedback | Coordinate Frame | Owner | Failure Handling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `initialize()` | none | `{ plcReady, robotReady, welderReady }` | Workcell | Pi Orchestrator | Abort if any subsystem reports fault/offline |
| `move_track(x_mm, vel_mm_s)` | `x_mm` (`mm`), `vel_mm_s` (`mm/s`) | `{ actual_mm, in_pos, elapsed_ms }` | `TRACK_1D` (`0..2000 mm`) | Linear Track PLC | Reject out-of-range limits; timeout / drive fault abort |
| `movej(joints_deg, speed_pct)` | `joints_deg[6]` (`deg`), `speed_pct` (`1..100%`) | `{ actual_joints_deg, settled }` | `JOINT` (`J1..J6`) | FANUC R-30iB Plus | Soft-limit check; `HOLD` & fault code capture |
| `movel(pose, vel_mm_s)` | `{x,y,z}` (`mm`), `{w,p,r}` (`deg`), `vel_mm_s` (`mm/s`) | `{ actual_pose, path_error_mm }` | `UFRAME[1]` / `UTOOL[1]` | FANUC R-30iB Plus | Singularity/reach check; `IMSTP` on collision/fault |
| `configure_weld(recipe)` | `{ program_id, current_A, voltage_V, wire_m_min, pre_gas_s, post_gas_s }` | `{ accepted, active_program }` | Process Space | Migatronic Sigma | Parameter bounds validation before arc enable |
| `weld(seam_end_pose, vel_mm_s)` | `seam_end_pose` (`mm, deg`), `vel_mm_s` (`mm/s`) | `{ weld_ok, avg_A, avg_V, samples[] }` | `UFRAME[1]` / `UTOOL[1]` | Coordinated FANUC + Migatronic | Watchdog aborts motion & cuts arc if `Arc_Detect == 0` for >150 ms |
| `emergency_stop(reason)` | `reason` (`string`) | `{ halted: true }` | All Frames | Hardware + All Controllers | Cuts `Weld_Start`, asserts FANUC `HOLD/IMSTP`, halts PLC |

## 2. Multi-Adapter Robot Portability (Zero Application Logic Rewrite)
The `FanucAdapter` interface decouples high-level calls (`movej`, `movel`, `getPose`) from transport details:
1. **Adapter A (`FanucSocketRmiAdapter`):** Serializes commands as JSON/ASCII packets over TCP/IP to a background KAREL Socket Messaging server (`MSG_PING` / `MSG_MOVEL` / `MSG_MOVEJ`) on the R-30iB Plus, writing `PR[1]` and triggering TP motion execution.
2. **Adapter B (`FanucEtherNetIpAdapter`):** Writes target coordinates into mapped Group Outputs (`GO[1..6]`) / Explicit CIP Registers (`PR[1]`, `R[1..10]`) and pulses UOP `UI[6] START` while monitoring `UO[3] PRG_RUN` and `UO[6] FAULT`.
Switching between Adapter A and Adapter B requires changing only `--adapter socket` or `--adapter eip` at startup—the welding application logic remains 100% unchanged.

## 3. Command-to-Device-to-Feedback & Complete Weld Cycle Pseudocode
```text
FUNCTION execute_command(device_adapter, cmd):
  VALIDATE cmd.parameters against device safety limits
  SEND device_specific_frame = device_adapter.encode(cmd)
  START watchdog_timer(cmd.timeout_ms)
  LOOP every 20 ms:
    raw_status = device_adapter.poll_feedback()
    IF raw_status.fault_active:
      CALL emergency_stop(raw_status.fault_code)
      RETURN Error(raw_status.fault_code)
    IF raw_status.completed:
      RETURN Ok(device_adapter.decode(raw_status))
    IF watchdog_timer.expired():
      CALL emergency_stop("TIMEOUT")
      RETURN Error("TIMEOUT")

FUNCTION run_weld_cycle(station_a_track_mm, seam_start, seam_end, recipe, station_b_track_mm):
  ASSERT initialize() == OK
  ASSERT move_track(station_a_track_mm, 250.0).in_pos == TRUE
  ASSERT movej(SAFE_APPROACH_JOINTS, 60).settled == TRUE
  ASSERT movel(seam_start, 120.0).settled == TRUE
  ASSERT configure_weld(recipe).accepted == TRUE
  welder.set_gas_purge(TRUE); SLEEP(recipe.pre_gas_s)
  welder.set_weld_start(TRUE)
  WAIT_UNTIL welder.arc_detect == TRUE (timeout 500 ms) ELSE emergency_stop("ARC_IGNITION_FAIL")
  WHILE robot.movel_step(seam_end, recipe.travel_speed_mm_s) NOT DONE:
    telemetry = welder.read_process_feedback()
    ASSERT telemetry.arc_detect == TRUE AND telemetry.gas_ok == TRUE
    LOG_TRACE(robot.pose, telemetry.current_A, telemetry.voltage_V)
  welder.set_weld_start(FALSE)
  SLEEP(recipe.post_gas_s); welder.set_gas_purge(FALSE)
  ASSERT movel(RETRACT_POSE, 150.0).settled == TRUE
  ASSERT movej(HOME_JOINTS, 70).settled == TRUE
  ASSERT move_track(station_b_track_mm, 250.0).in_pos == TRUE
```

## 4. Additional System Engineering Considerations
1. **Tool Center Point (TCP) & UFRAME Calibration Verification:** Touch-sense or wire-tip TCP check routine before production start so thermal torch wear does not shift seam alignment.
2. **Arc-Loss & Burn-Back Watchdog:** Immediate `HOLD` on FANUC motion if `Arc_Detect` drops mid-seam to prevent dragging unmelted wire across the workpiece.
3. **Persistent Weld Quality Black-Box (`JSONL` Trace):** Per-sample logging of `(timestamp, track_mm, tcp_pose, current_A, voltage_V, wire_m_min)` for ISO 3834 weld traceability.