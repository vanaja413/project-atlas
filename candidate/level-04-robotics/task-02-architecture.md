# Task 2 — Electrical & Communication Architecture

## 1. Primary Architecture (Supervisory Raspberry Pi + Deterministic PLC & Robot Controllers)

```text
                    +-----------------------------------------------+
                    |          RASPBERRY PI 4/5 (Workcell CLI)      |
                    |  - Unified Control Abstraction & CLI Engine   |
                    |  - Recipe Manager & Telemetry Trace Logger    |
                    +-------+---------------+---------------+-------+
                            |               |               |
          Modbus-TCP /      |  TCP/IP       |  EtherNet/IP  |  24V DC Hardwired
          OPC-UA (RJ45)     |  Socket / RMI |  Scanner(RJ45)|  Safety / Interlock
                            v               v               v
  +-------------------------+   +-----------------------+   +-------------------------+
  |   LINEAR TRACK PLC      |   |  FANUC R-30iB PLUS    |   |  MIGATRONIC SIGMA       |
  |  (Track Motion Owner)   |   |  (Robot Motion Owner) |   |  + ANYBUS ETHERNET/IP   |
  | - Servo Drive + Encoder |   | - 6-Axis Servo Amp    |   | - CC/CV Inverter Source |
  | - Home / Limit Switches |   | - UFRAME/UTOOL IK     |   | - Wire Feeder + Gas Vlv |
  +------------+------------+   +-----------+-----------+   +------------+------------+
               |                            |                            |
               | (Robot Base Mounted)       | (Hollow-Wrist Torch)       | (Power + Shield Gas)
               +============ Mechanical ====+========= Welding ==========+
                                      [ WORKCELL SEAM ]
```

## 2. Interfaces, Signal Directions, Electrical Compatibility & Control Ownership
1. **Raspberry Pi <-> Linear Track PLC (Industrial Ethernet — Modbus-TCP / EtherNet-IP, 100BASE-TX Cat5e Shielded):**
   - *Pi -> PLC:* `Target_Position_mm`, `Max_Velocity_mm_s`, `Move_Execute`, `Fault_Reset`.
   - *PLC -> Pi:* `Actual_Position_mm`, `In_Position (IN_POS)`, `Busy`, `Limit_Switch_Status`, `Drive_Fault_Code`.
   - *Control Ownership:* PLC owns closed-loop servo position, acceleration ramps, and hardware over-travel limits.
2. **Raspberry Pi <-> FANUC R-30iB Plus (Ethernet TCP/IP Port 1 — KAREL Socket / RMI + UOP):**
   - *Pi -> FANUC:* Target `PR[1]` Cartesian coordinates `(X, Y, Z, W, P, R)`, motion mode (`J` vs `L`), speed (`mm/s` or `%`), `UOP START / HOLD / FAULT_RESET`.
   - *FANUC -> Pi:* Live TCP pose, joint angles `J1..J6`, `Motion_Complete`, `Servo_Ready`, `Alarm_Code`.
   - *Control Ownership:* R-30iB Plus owns 6-DOF inverse kinematics, path interpolation, singularity avoidance, and servo loops.
3. **Raspberry Pi / FANUC <-> Migatronic Sigma Anybus (EtherNet/IP Cyclic Assembly, 24V Galvanic Isolation):**
   - *Master -> Migatronic:* `Weld_Start`, `Gas_Purge`, `Wire_Inch`, `Program_Select`, `Current_Set_A`, `Voltage_Trim_V`.
   - *Migatronic -> Master:* `Source_Ready`, `Arc_Detect`, `Gas_OK`, `Actual_Current_A`, `Actual_Voltage_V`, `Wire_Speed_m_min`, `Fault_Code`.
4. **Electrical Compatibility & Safety Circuit (24V DC Sourcing/Sinking + Dual-Channel E-Stop):**
   - Raspberry Pi 3.3V GPIO is **never** wired directly to industrial 24V I/O; optocoupler / relay isolation boards bridge 3.3V logic to 24V DC PLC/FANUC UOP (`IMSTP`, `HOLD`).
   - Dual-channel hardware E-Stop loop (`EES1/EES2` on FANUC + Safety Relay cutting PLC drive enable & Migatronic contactor) operates independently of software.

## 3. Coordination Sequence (Track -> Robot -> Weld)
1. **Sequential Interlock Rule:** Track motion (`move_track`) and arm welding (`weld`) are strictly mutually exclusive in baseline operation (`Track_Moving == 0` required before `Robot_Move` or `Arc_Start`).
2. **Cycle Flow:** Pi commands PLC to Station A -> waits for `IN_POS == 1` -> Pi commands FANUC `movej` approach & `movel` seam start -> Pi configures Migatronic recipe & asserts `Weld_Start` -> verifies `Arc_Detect == 1` within `500 ms` -> commands FANUC `movel` seam end while polling `Actual_Current_A` / `Actual_Voltage_V` -> clears `Weld_Start` (crater fill + post-flow) -> retracts FANUC arm -> moves PLC track to Station B.

## 4. Alternative Architecture & Trade-Off Justification
- **Alternative:** **PLC-Centric EtherNet/IP Scanner Architecture**, where the PLC is the sole EtherNet/IP Scanner communicating directly with both the FANUC R-30iB Plus (Adapter) and Migatronic Anybus (Adapter), while the Raspberry Pi sends high-level JSON job commands to the PLC over REST/OPC-UA.
- **Trade-Offs:**
  - *Pros:* Hard real-time deterministic cyclic I/O (1–4 ms RPI) handled entirely by industrial PLC hardware; zero Linux OS jitter on arc-start/stop timing; simpler safety-zone interlocking inside PLC ladder logic.
  - *Cons:* Harder to extend or add new robot kinematics/recipes without modifying PLC ladder/structured-text code; less flexible for rapid CLI prototyping and direct multi-vendor adapter swapping on the Raspberry Pi.