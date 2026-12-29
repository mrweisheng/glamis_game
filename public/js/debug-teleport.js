// 调试传送：正常玩法、帮助与菜单都不提供入口，只保留 ?debug 下的调试钩子。
// 传送不点亮新区域，并切断探索轨迹连接与车辙笔。
export function createDebugTeleport({ params, terrainData, spawn, spawnYaw, getCar, getBots, getPens, clearContacts, getTlog, exploration, menu, resetCamera, onTeleport, toast, fmt }) {
  const H = (x, z) => terrainData.height(x, z);

  function teleportPose(p, placeXZ) {
    if (p.kind === 'start') return { x: spawn.x, z: spawn.z, yaw: spawnYaw };
    const c = placeXZ(p, terrainData.meta);
    if (p.kind === 'hill') {
      // 地标附近的最高点，再沿最陡坡面下到坡底作为起跑点
      let top = c, th = -1e9;
      for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) {
        if (i * i + j * j > 900) continue;
        const x = c.x + i * 10, z = c.z + j * 10, h = H(x, z);
        if (h > th) { th = h; top = { x, z }; }
      }
      let best = null;
      for (let a = 0; a < 24; a++) {
        const dx = Math.sin(a / 24 * Math.PI * 2), dz = Math.cos(a / 24 * Math.PI * 2);
        // 沿下坡走到坡度变缓为止
        let d = 10, prev = th;
        for (; d < 400; d += 5) { const h = H(top.x + dx * d, top.z + dz * d); if (prev - h < 5 * 0.08) break; prev = h; }
        const drop = th - prev;
        if (!best || drop > best.drop) best = { drop, x: top.x + dx * (d + 15), z: top.z + dz * (d + 15), dx, dz };
      }
      return { x: best.x, z: best.z, yaw: Math.atan2(-best.dx, -best.dz) };
    }
    if (p.kind === 'bowl') {
      let lo = c, lh = 1e9;
      for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) {
        if (i * i + j * j > 400) continue;
        const x = c.x + i * 10, z = c.z + j * 10, h = H(x, z);
        if (h < lh) { lh = h; lo = { x, z }; }
      }
      // 朝向碗地最高的一面墙
      let ya = 0, hb = -1e9;
      for (let a = 0; a < 24; a++) { const yaw = a / 24 * Math.PI * 2, h = H(lo.x + Math.sin(yaw) * 70, lo.z + Math.cos(yaw) * 70); if (h > hb) { hb = h; ya = yaw; } }
      return { x: lo.x, z: lo.z, yaw: ya };
    }
    // 营地：停在点上，面向最近的最高沙丘
    let ya = 0, hb = -1e9;
    for (let a = 0; a < 24; a++) { const yaw = a / 24 * Math.PI * 2, h = H(c.x + Math.sin(yaw) * 200, c.z + Math.cos(yaw) * 200); if (h > hb) { hb = h; ya = yaw; } }
    return { x: c.x, z: c.z, yaw: ya };
  }

  function teleport(id, place, placeXZ) {
    if (!params.has('debug')) return false;
    const p = place.find(q => q.id === id);
    if (!p) return false;
    const t = teleportPose(p, placeXZ);
    const car = getCar(), bots = getBots(), pens = getPens(), tlog = getTlog();
    car.reset(t.x, t.z, t.yaw);
    for (let i = 0; i < 4; i++) { clearContacts(i); const r = pens[i].lift(); if (r) tlog.addOwn(r); }
    // 电脑沙地车跟着一起过去
    for (const b of bots) { b.spawnNear(t.x, t.z, 80, 400); b.prevContact = [null, null, null, null]; for (const pn of b.pens) pn.lift(); }
    exploration.markDiscontinuity();
    onTeleport?.();
    resetCamera();
    menu.toggle(false);
    toast(fmt('调试传送：{name}', { name: p.name }));
    return true;
  }

  return { teleport, teleportPose };
}
