export class SimulatedWorkcellHardware {
  constructor() {
    this.plc = { ready: true, posMm: 0.0, targetMm: 0.0, inPos: true, fault: null };
    this.fanuc = { ready: true, mode: 'AUTO', jointsDeg: [0, -25, 35, 0, -45, 0], tcpPose: { x: 420.0, y: 0.0, z: 510.0, w: 180.0, p: 0.0, r: 0.0 }, fault: null };
    this.migatronic = { ready: true, programId: 1, setCurrentA: 150, setVoltageV: 20.0, wireSpeedMMin: 7.0, gasPurge: false, weldStart: false, arcDetect: false, gasOk: true, actualCurrentA: 0, actualVoltageV: 0, fault: null };
  }
}
