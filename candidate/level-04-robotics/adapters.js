export class PlcTrackAdapter {
  constructor(hw) { this.hw = hw; }
  async initialize() { this.hw.plc.ready = true; return { device: 'PLC_LinearTrack', ready: true, pos_mm: this.hw.plc.posMm }; }
  async moveTrack(targetMm, velMmS) {
    if (targetMm < 0 || targetMm > 2000) throw new Error('TRACK_OUT_OF_RANGE');
    const dist = Math.abs(targetMm - this.hw.plc.posMm);
    const steps = Math.max(3, Math.ceil(dist / 300));
    const traces = [];
    this.hw.plc.inPos = false;
    for (let s = 1; s <= steps; s++) {
      this.hw.plc.posMm = Number((this.hw.plc.posMm + (targetMm - this.hw.plc.posMm) * (s / steps)).toFixed(1));
      traces.push({ pos_mm: this.hw.plc.posMm, vel_mm_s: velMmS, in_pos: s === steps });
    }
    this.hw.plc.posMm = targetMm;
    this.hw.plc.inPos = true;
    return { actual_mm: this.hw.plc.posMm, in_pos: true, steps: traces };
  }
}

export class FanucSocketRmiAdapter {
  constructor(hw) { this.hw = hw; this.protocol = 'TCP_IP_KAREL_SOCKET_RMI'; }
  async initialize() { return { device: 'FANUC_R30iB_Plus', protocol: this.protocol, ready: this.hw.fanuc.ready, frame: 'UFRAME[1]/UTOOL[1]' }; }
  async movej(jointsDeg, speedPct) {
    this.hw.fanuc.jointsDeg = [...jointsDeg];
    return { protocol: this.protocol, wire_cmd: 'RMI_MOVEJ ' + JSON.stringify(jointsDeg) + ' SPD=' + speedPct + '%', actual_joints_deg: this.hw.fanuc.jointsDeg, settled: true };
  }
  async movel(pose, velMmS) {
    this.hw.fanuc.tcpPose = { ...pose };
    return { protocol: this.protocol, wire_cmd: 'RMI_MOVEL PR[1]=' + JSON.stringify(pose) + ' VEL=' + velMmS + 'mm/s', actual_pose: this.hw.fanuc.tcpPose, settled: true };
  }
}

export class FanucEtherNetIpAdapter {
  constructor(hw) { this.hw = hw; this.protocol = 'ETHERNET_IP_CYCLIC_UOP_PR'; }
  async initialize() { return { device: 'FANUC_R30iB_Plus', protocol: this.protocol, ready: this.hw.fanuc.ready, frame: 'UFRAME[1]/UTOOL[1]' }; }
  async movej(jointsDeg, speedPct) {
    this.hw.fanuc.jointsDeg = [...jointsDeg];
    return { protocol: this.protocol, wire_cmd: 'CIP_SET PR[1]=' + JSON.stringify(jointsDeg) + '; PULSE UI[6:START] SPD=' + speedPct + '%', actual_joints_deg: this.hw.fanuc.jointsDeg, settled: true };
  }
  async movel(pose, velMmS) {
    this.hw.fanuc.tcpPose = { ...pose };
    return { protocol: this.protocol, wire_cmd: 'CIP_SET PR[1]=' + JSON.stringify(pose) + '; PULSE UI[6:START] VEL=' + velMmS + 'mm/s', actual_pose: this.hw.fanuc.tcpPose, settled: true };
  }
}

export class MigatronicAnybusAdapter {
  constructor(hw) { this.hw = hw; this.protocol = 'ANYBUS_ETHERNET_IP_10010208'; }
  async initialize() { return { device: 'Migatronic_Sigma_Select', protocol: this.protocol, ready: this.hw.migatronic.ready, gas_ok: this.hw.migatronic.gasOk }; }
  async configureRecipe(r) {
    Object.assign(this.hw.migatronic, { programId: r.program_id, setCurrentA: r.current_A, setVoltageV: r.voltage_V, wireSpeedMMin: r.wire_m_min });
    return { protocol: this.protocol, out_assembly: { prog: r.program_id, A: r.current_A, V: r.voltage_V, wire: r.wire_m_min }, accepted: true };
  }
  setGasPurge(on) { this.hw.migatronic.gasPurge = on; return { gas_purge: on, gas_ok: this.hw.migatronic.gasOk }; }
  setWeldStart(on) {
    this.hw.migatronic.weldStart = on;
    this.hw.migatronic.arcDetect = on;
    this.hw.migatronic.actualCurrentA = on ? this.hw.migatronic.setCurrentA : 0;
    this.hw.migatronic.actualVoltageV = on ? this.hw.migatronic.setVoltageV : 0;
    return { weld_start: on, arc_detect: this.hw.migatronic.arcDetect };
  }
  sampleTelemetry(stepIdx, injectArcLoss = false) {
    if (injectArcLoss && stepIdx === 3) {
      this.hw.migatronic.arcDetect = false;
      this.hw.migatronic.actualCurrentA = 0;
      this.hw.migatronic.fault = 'E04_ARC_LOSS';
    }
    const jitterA = this.hw.migatronic.arcDetect ? Number(((Math.sin(stepIdx) * 2.1)).toFixed(1)) : 0;
    const jitterV = this.hw.migatronic.arcDetect ? Number(((Math.cos(stepIdx) * 0.25)).toFixed(2)) : 0;
    return {
      arc_detect: this.hw.migatronic.arcDetect,
      gas_ok: this.hw.migatronic.gasOk,
      actual_current_A: Number((this.hw.migatronic.actualCurrentA + jitterA).toFixed(1)),
      actual_voltage_V: Number((this.hw.migatronic.actualVoltageV + jitterV).toFixed(2)),
      wire_speed_m_min: this.hw.migatronic.arcDetect ? this.hw.migatronic.wireSpeedMMin : 0,
      fault: this.hw.migatronic.fault
    };
  }
}
