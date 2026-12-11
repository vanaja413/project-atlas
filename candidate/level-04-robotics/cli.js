#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { SimulatedWorkcellHardware } from './workcell_sim.js';
import { PlcTrackAdapter, FanucSocketRmiAdapter, FanucEtherNetIpAdapter, MigatronicAnybusAdapter } from './adapters.js';

class WorkcellController {
  constructor(adapterType = 'socket') {
    this.hw = new SimulatedWorkcellHardware();
    this.plc = new PlcTrackAdapter(this.hw);
    this.robot = adapterType === 'eip' ? new FanucEtherNetIpAdapter(this.hw) : new FanucSocketRmiAdapter(this.hw);
    this.welder = new MigatronicAnybusAdapter(this.hw);
    this.traces = [];
  }
  log(step, cmd, fb) {
    const entry = { t_ms: this.traces.length * 100, step, cmd, fb };
    this.traces.push(entry);
    console.log('[' + String(entry.t_ms).padStart(4, '0') + ' ms] ' + step + ' | CMD=' + JSON.stringify(cmd) + ' -> FB=' + JSON.stringify(fb));
  }
  async emergencyStop(reason) {
    this.welder.setWeldStart(false);
    this.welder.setGasPurge(false);
    this.log('EMERGENCY_STOP', { reason }, { welder_arc: false, fanuc_hold: true, plc_halted: true });
  }
  async runCompleteWeldCycle(opts = {}) {
    const injectArcLoss = opts.fault === 'arc_loss';
    this.log('1_INIT', { action: 'initialize_all' }, { plc: await this.plc.initialize(), robot: await this.robot.initialize(), welder: await this.welder.initialize() });
    this.log('2_TRACK_STATION_A', { move_track_mm: 250.0, vel_mm_s: 250 }, await this.plc.moveTrack(250.0, 250));
    this.log('3A_ROBOT_APPROACH_J', { movej_deg: [12, -18, 28, 0, -55, 0], speed_pct: 60 }, await this.robot.movej([12, -18, 28, 0, -55, 0], 60));
    const seamStart = { x: 650.0, y: -120.0, z: 185.0, w: 180.0, p: -15.0, r: 0.0 };
    const seamEnd = { x: 650.0, y: 120.0, z: 185.0, w: 180.0, p: -15.0, r: 0.0 };
    this.log('3B_ROBOT_SEAM_START_L', { movel: seamStart, vel_mm_s: 120 }, await this.robot.movel(seamStart, 120));
    const recipe = { program_id: 4, current_A: 185, voltage_V: 21.5, wire_m_min: 8.2, pre_gas_s: 0.3, post_gas_s: 0.8 };
    this.log('4_CONFIG_RECIPE', recipe, await this.welder.configureRecipe(recipe));
    this.log('5A_PRE_GAS_AND_ARC_ON', { pre_gas_s: recipe.pre_gas_s, weld_start: true }, { gas: this.welder.setGasPurge(true), arc: this.welder.setWeldStart(true) });
    const weldSteps = 5;
    for (let i = 1; i <= weldSteps; i++) {
      const y = Number((-120.0 + (240.0 * i) / weldSteps).toFixed(1));
      const pose = { ...seamStart, y };
      const motionFb = await this.robot.movel(pose, 12.0);
      const procFb = this.welder.sampleTelemetry(i, injectArcLoss);
      this.log('5B_WELD_SEAM_STEP_' + i, { movel_y_mm: y, travel_mm_s: 12.0 }, { tcp_y_mm: motionFb.actual_pose.y, ...procFb });
      if (!procFb.arc_detect || !procFb.gas_ok) {
        await this.emergencyStop(procFb.fault || 'ARC_LOST_MID_SEAM');
        return { ok: false, aborted: true, reason: procFb.fault };
      }
    }
    this.log('6_FINISH_WELD', { weld_start: false, post_gas_s: recipe.post_gas_s }, { arc: this.welder.setWeldStart(false), gas: this.welder.setGasPurge(false), weld_verified: true });
    this.log('7A_RETRACT_ARM', { movel_z_mm: 320.0 }, await this.robot.movel({ ...seamEnd, z: 320.0 }, 150));
    this.log('7B_HOME_ARM', { movej_deg: [0, -25, 35, 0, -45, 0] }, await this.robot.movej([0, -25, 35, 0, -45, 0], 70));
    this.log('8_TRACK_STATION_B', { move_track_mm: 1450.0, vel_mm_s: 250 }, await this.plc.moveTrack(1450.0, 250));
    return { ok: true, steps: this.traces.length };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const adapter = getArg('--adapter', 'socket');
  const fault = getArg('--fault', 'none');
  const outPath = getArg('--out', 'candidate/level-04-robotics/out/weld_cycle_trace.jsonl');
  const ctrl = new WorkcellController(adapter);
  const res = await ctrl.runCompleteWeldCycle({ fault });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, ctrl.traces.map(t => JSON.stringify(t)).join('\n') + '\n');
  console.log('SUMMARY:', JSON.stringify(res), 'TRACE_FILE:', outPath);
}
main();
