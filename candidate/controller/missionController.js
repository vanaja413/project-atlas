function averagePose(readings) {
  let sx = 0, sy = 0, sz = 0, sinSum = 0, cosSum = 0;
  for (const r of readings) {
    const pos = r.position || r.pose?.position;
    const yaw = r.yaw ?? r.pose?.yaw ?? 0;
    sx += pos[0];
    sy += pos[1];
    sz += pos[2];
    sinSum += Math.sin(yaw);
    cosSum += Math.cos(yaw);
  }
  const n = readings.length;
  return {
    position: [sx / n, sy / n, sz / n],
    yaw: Math.atan2(sinSum / n, cosSum / n),
  };
}

function findStationB(envData) {
  const keywords = ['station_b', 'station b', 'processing', 'destination', 'target'];
  const stations = envData.stations || envData.targets || {};

  if (Array.isArray(stations)) {
    for (const st of stations) {
      const label = `${st.id || ''} ${st.name || ''}`.toLowerCase();
      if (keywords.some((k) => label.includes(k))) {
        return st.position || st.pose?.position;
      }
    }
  } else if (typeof stations === 'object') {
    for (const [key, val] of Object.entries(stations)) {
      if (keywords.some((k) => key.toLowerCase().includes(k))) {
        return val.position || val.pose?.position;
      }
    }
  }

  for (const [key, val] of Object.entries(envData)) {
    if (val && typeof val === 'object' && keywords.some((k) => key.toLowerCase().includes(k))) {
      if (val.position) return val.position;
      if (val.pose?.position) return val.pose.position;
    }
  }
  throw new Error('Could not dynamically locate Processing Station B.');
}

async function isSegmentFree(api, fromJoints, toJoints) {
  const res = await api.checkCollision({ fromJoints, toJoints }, { safetyMargin: 0.002 });
  if (!res?.ok) return false;
  const d = res.data || {}; return !(d.colliding || d.collision || d.inCollision || d.collides || d.hasCollision || d.hit);
}

async function solveIKSafe(api, position, yaw, seedJoints) {
  const res = await api.solveIK({ position, yaw }, { seedJoints });
  if (!res?.ok || res.data?.reachable === false) return null;
  return res.data?.joints || res.data?.solution || null;
}

async function findCollisionFreePath(api, startJoints, startPos, startYaw, goalPos, goalYaw) {
  let hoverStart = [startPos[0], startPos[1], Math.min(0.75, startPos[2] + 0.14)];
  const hoverGoal = [goalPos[0], goalPos[1], Math.min(0.75, goalPos[2] + 0.14)];

  let qHoverStart = await solveIKSafe(api, hoverStart, startYaw, startJoints);
  if (!qHoverStart || !(await isSegmentFree(api, startJoints, qHoverStart))) {
    hoverStart = [startPos[0], startPos[1], startPos[2] + 0.10];
    qHoverStart = await solveIKSafe(api, hoverStart, startYaw, startJoints);
    if (!qHoverStart || !(await isSegmentFree(api, startJoints, qHoverStart))) {
      return null;
    }
  }

  // 1. Direct hover-to-hover path
  const qHoverGoalDirect = await solveIKSafe(api, hoverGoal, goalYaw, qHoverStart);
  if (qHoverGoalDirect && (await isSegmentFree(api, qHoverStart, qHoverGoalDirect))) {
    const qGoal = await solveIKSafe(api, goalPos, goalYaw, qHoverGoalDirect);
    if (qGoal && (await isSegmentFree(api, qHoverGoalDirect, qGoal))) {
      return [qHoverStart, qHoverGoalDirect, qGoal];
    }
  }

  const midX = (startPos[0] + goalPos[0]) / 2;
  const midY = (startPos[1] + goalPos[1]) / 2;

  // 2. Single-waypoint detours (high arc over 0.42m wall, Y-detour around 0.88m pillar, outer X around inner rack)
  const candidates = []; for (const z of [0.35, 0.45, 0.55, 0.63, 0.70, 0.75]) { for (const x of [0.18, 0.24, 0.32, 0.40, 0.48, 0.56, 0.64]) { for (const y of [-0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36]) { candidates.push([x, y, z]); } } } candidates.sort((a, b) => Math.hypot(a[0]-midX, a[1]-midY) - Math.hypot(b[0]-midX, b[1]-midY)); for (const z of [0.35, 0.45, 0.55, 0.63, 0.70, 0.75]) { for (const x of [0.18, 0.24, 0.32, 0.40, 0.48, 0.56, 0.64]) { for (const y of [-0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36]) { candidates.push([x, y, z]); } } } candidates.sort((a, b) => Math.hypot(a[0]-midX, a[1]-midY) - Math.hypot(b[0]-midX, b[1]-midY));

  for (const wp of candidates) {
    const qMid = await solveIKSafe(api, wp, goalYaw, qHoverStart);
    if (!qMid || !(await isSegmentFree(api, qHoverStart, qMid))) continue;

    const qHG = await solveIKSafe(api, hoverGoal, goalYaw, qMid);
    if (!qHG || !(await isSegmentFree(api, qMid, qHG))) continue;

    const qGoal = await solveIKSafe(api, goalPos, goalYaw, qHG);
    if (qGoal && (await isSegmentFree(api, qHG, qGoal))) {
      return [qHoverStart, qMid, qHG, qGoal];
    }
  }

  // 3. Two-waypoint wide U-detour around tall pillars
  for (const sideY of [0.30, -0.30, 0.38, -0.38]) {
    for (const zH of [0.42, 0.55]) {
      const wp1 = [startPos[0], sideY, zH];
      const wp2 = [goalPos[0], sideY, zH];

      const q1 = await solveIKSafe(api, wp1, startYaw, qHoverStart);
      if (!q1 || !(await isSegmentFree(api, qHoverStart, q1))) continue;

      const q2 = await solveIKSafe(api, wp2, goalYaw, q1);
      if (!q2 || !(await isSegmentFree(api, q1, q2))) continue;

      const qHG = await solveIKSafe(api, hoverGoal, goalYaw, q2);
      if (!qHG || !(await isSegmentFree(api, q2, qHG))) continue;

      const qGoal = await solveIKSafe(api, goalPos, goalYaw, qHG);
      if (qGoal && (await isSegmentFree(api, qHG, qGoal))) {
        return [qHoverStart, q1, q2, qHG, qGoal];
      }
    }
  }

  return null;
}

export async function runMission(api) {
  await api.openGripper();

  const envRes = await api.scanEnvironment();
  if (!envRes?.ok) throw new Error(`scanEnvironment failed: ${envRes?.message}`);
  const stationBPos = findStationB(envRes.data);

  // Pick EM-01 with ±10mm noise averaging & GRIPPER_SLIP_FAULT recovery
  let grasped = false;
  let lastEmPose = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const samples = [];
    for (let s = 0; s < 5; s++) {
      const pRes = await api.getObjectPose('EM-01');
      if (pRes?.ok) samples.push(pRes.data);
    }
    if (!samples.length) throw new Error('Failed to read EM-01 pose.');

    const emPose = averagePose(samples);
    lastEmPose = emPose;

    const state = (await api.getRobotState()).data;
    const currJoints = state.joints;
    const currTcp = state.tcpPose?.position || [0.38, 0, 0.60];
    const currYaw = state.tcpPose?.yaw ?? 0;

    const preGraspPos = [emPose.position[0], emPose.position[1], emPose.position[2] + 0.11];
    const pathToPick = await findCollisionFreePath(
      api,
      currJoints,
      currTcp,
      currYaw,
      preGraspPos,
      emPose.yaw
    );
    if (!pathToPick) throw new Error('No collision-free path to EM-01.');

    for (const q of pathToPick) {
      const mRes = await api.moveJoints(q, { speedScale: 0.85 });
      if (!mRes?.ok) throw new Error(`Approach failed: ${mRes?.message}`);
    }

    const descRes = await api.moveToPose(
      { position: emPose.position, yaw: emPose.yaw },
      { mode: 'linear', speedScale: 0.45 }
    );
    if (!descRes?.ok) throw new Error(`Descent failed: ${descRes?.message}`);

    const gripRes = await api.closeGripper();
    const inspRes = await api.inspectGripper();
    const gData = inspRes?.data || {};

    const holding =
      gripRes?.ok &&
      gripRes?.code !== 'GRIPPER_SLIP_FAULT' &&
      (JSON.stringify(gData).includes('EM-01') || gData.hasObject || gData.closed);

    if (holding) {
      grasped = true;
      break;
    }

    // Slip recovery: open gripper, lift cleanly, retry
    await api.openGripper();
    await api.moveToPose(
      { position: preGraspPos, yaw: emPose.yaw },
      { mode: 'linear', speedScale: 0.5 }
    );
  }

  if (!grasped) throw new Error('Failed to grasp EM-01 after retries.');

  // Lift straight up before planning obstacle-free transfer
  const postPick = (await api.getRobotState()).data;
  const pickTcp = postPick.tcpPose?.position || lastEmPose.position;
  const pickYaw = postPick.tcpPose?.yaw ?? lastEmPose.yaw;
  const liftPos = [pickTcp[0], pickTcp[1], pickTcp[2] + 0.11];

  await api.moveToPose(
    { position: liftPos, yaw: pickYaw },
    { mode: 'linear', speedScale: 0.5 }
  );

  const liftedJoints = (await api.getRobotState()).data.joints;
  const placeHoverPos = [stationBPos[0], stationBPos[1], stationBPos[2] + 0.14];
  const placeReleasePos = [stationBPos[0], stationBPos[1], stationBPos[2] + 0.004];

  const pathToPlace = await findCollisionFreePath(
    api,
    liftedJoints,
    liftPos,
    pickYaw,
    placeHoverPos,
    0
  );
  if (!pathToPlace) throw new Error('No collision-free path to Processing Station B.');

  for (const q of pathToPlace) {
    const mRes = await api.moveJoints(q, { speedScale: 0.80 });
    if (!mRes?.ok) throw new Error(`Transfer failed: ${mRes?.message}`);
  }

  // Linear descent & safe release (< 25mm XY, < 45mm surface height)
  const dropDesc = await api.moveToPose(
    { position: placeReleasePos, yaw: 0 },
    { mode: 'linear', speedScale: 0.40 }
  );
  if (!dropDesc?.ok) throw new Error(`Place descent failed: ${dropDesc?.message}`);

  const relRes = await api.openGripper();
  if (!relRes?.ok) throw new Error(`Release failed: ${relRes?.message}`);

  await api.moveToPose(
    { position: placeHoverPos, yaw: 0 },
    { mode: 'linear', speedScale: 0.60 }
  );
}

export default runMission;