# Task 1 — Documentation & Capability Discovery

## 1. Documented Device Capability Inventory

### A. FANUC ARC Mate 100iD + R-30iB Plus Controller
- **Controller & Motion Engine (`01-fanuc-programming.pdf`, `03-fanuc-basic-operator.pdf`):** Supports Joint (`J P[i] % FINE/CNT`), Linear (`L P[i] mm/sec FINE/CNT`), and Circular (`C`) motion instructions across 6 axes (`J1-J6`), referencing Position Registers (`PR[1..100]`) and Numeric Registers (`R[1..200]`) dynamically at runtime.
- **Coordinate Frames (`03-fanuc-basic-operator.pdf`, Sec. Frame Setup):** Supports `WORLD` (base origin), `UFRAME` (workpiece fixture frame at Station A / Station B), and `UTOOL` (welding torch TCP tip & approach vector), allowing seam trajectories to be defined relative to workpiece fixtures rather than raw joint angles.
- **External Control & Communication Interfaces (`01-fanuc-programming.pdf`, `02-fanuc-initial-setup.pdf`):**
  1. **User Socket Messaging (KAREL / TCP-IP) & Remote Motion Interface (RMI):** Enables a host computer (Raspberry Pi) to stream target poses/registers and read back Cartesian coordinates (`$SCR_GRP[1].$MCH_POS_X..R`), joint angles, and program status over standard Ethernet TCP/IP.
  2. **EtherNet/IP Scanner/Adapter & UOP (`02-fanuc-initial-setup.pdf`):** Maps cyclic Digital I/O (`DI/DO`), Group I/O (`GI/GO`), and User Operator Panel (`UOP`: `UI[1..18]` / `UO[1..20]` including `IMSTP`, `HOLD`, `SFSPD`, `CSTOPI`, `FAULT_RESET`, `START`, `RSR/PNS`) for deterministic PLC/host handshake.
- **Arc Welding Process Integration (`01-fanuc-programming.pdf`, ArcTool):** Native `Arc Start[sched]` and `Arc End[sched]` instructions coordinate torch motion with welder start/stop handshakes (`Weld Start`, `Arc Detect`, `Gas Purge`, `Wire Inch`).
- **Mechanical Unit Envelope & Limitations (`04-fanuc-mechanical-unit.pdf`):** ARC Mate 100iD provides 6-axis hollow-wrist torch routing (`1441 mm` reach, `12 kg` wrist payload). Requires 24V DC sourcing/sinking I/O isolation, dual-channel E-Stop (`EES1/EES2`), and strict speed-override (`$MCR.$GENOVERRIDE`) & workspace boundary checks.

### B. Migatronic Sigma Welding Power Source + Anybus EtherNet/IP Adapter (`05-migatronic-anybus-mapping.pdf`)
- **Communication Interface:** Anybus CompactCom EtherNet/IP slave adapter exposing cyclic input/output assemblies over 100BASE-TX Industrial Ethernet.
- **Command Assembly (Master -> Welder):**
  - Control bits: `Weld Start / Arc Trigger`, `Gas Purge`, `Wire Inch Forward/Reverse`, `Error Reset`, `Quick Pulse / Synergic Mode`.
  - Process setpoints (16-bit words): `Program / Job Number`, `Current / Wire-Feed Setpoint`, `Voltage Trim`, `Arc Length / Dynamics Trim`.
- **Status Assembly (Welder -> Master):**
  - Status bits: `Power Source Ready`, `Arc Detect (Arc Established)`, `Process Error / Fault`, `Gas Flow OK`, `Over-Temperature`.
  - Live telemetry (16-bit words): `Measured Welding Current (A)`, `Measured Arc Voltage (V)`, `Measured Wire Feed Speed (m/min)`, `Error Code`.
- **Limitations:** The Anybus adapter is an EtherNet/IP **Adapter (slave)**, not a Scanner; therefore either the PLC or a Python/Node EtherNet/IP Scanner on the Raspberry Pi must own the cyclic I/O connection, and the Migatronic power source only regulates electrical arc physics (CC/CV waveform)—it has zero awareness of torch position or travel speed.

## 2. System Integration Strategy
- **Control Ownership Split:** The PLC retains deterministic ownership of the 1-axis motorized linear track and hardware safety chain; the FANUC R-30iB Plus retains closed-loop 6-DOF inverse kinematics and linear seam interpolation; the Migatronic Sigma regulates high-frequency arc power; the Raspberry Pi runs the unified CLI workcell orchestrator, translating high-level tasks (`move_track`, `movej`, `movel`, `weld`) into device commands and verifying closed-loop feedback before advancing stages.