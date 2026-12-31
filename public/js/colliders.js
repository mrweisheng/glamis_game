// 2D 障碍碰撞（纯逻辑）：圆形与定向矩形（OBB）障碍、空间哈希查询、车辆三圆近似与扫掠防穿透。
// 只处理水平面推离与速度法向衰减，不改重力、悬挂或地形物理；不依赖 DOM / Three.js。

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

function circlePush(px, pz, r, c) {
  const dx = px - c.x, dz = pz - c.z;
  const rr = r + c.r;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2);
  if (d < 1e-6) return { nx: 1, nz: 0, depth: rr, px: px + rr, pz };
  const nx = dx / d, nz = dz / d;
  return { nx, nz, depth: rr - d, px: px + nx * (rr - d), pz: pz + nz * (rr - d) };
}

function boxPush(px, pz, r, b) {
  const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0);
  const dx = px - b.x, dz = pz - b.z;
  // 世界 → 箱体本地（与 Three 的 rotation.y 约定一致）
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = Math.max(-b.hx, Math.min(b.hx, lx));
  const qz = Math.max(-b.hz, Math.min(b.hz, lz));
  let ox = lx - qx, oz = lz - qz;
  const d2 = ox * ox + oz * oz;
  let nlx, nlz, depth;
  if (d2 > 1e-12) {
    if (d2 >= r * r) return null;
    const d = Math.sqrt(d2);
    nlx = ox / d; nlz = oz / d; depth = r - d;
  } else {
    // 圆心在箱体内：沿最近面推出
    const pxDist = b.hx - Math.abs(lx), pzDist = b.hz - Math.abs(lz);
    if (pxDist <= pzDist) { nlx = lx >= 0 ? 1 : -1; nlz = 0; depth = pxDist + r; }
    else { nlx = 0; nlz = lz >= 0 ? 1 : -1; depth = pzDist + r; }
  }
  // 本地法线 → 世界法线
  const nx = nlx * c + nlz * s;
  const nz = -nlx * s + nlz * c;
  return { nx, nz, depth, px: px + nx * depth, pz: pz + nz * depth };
}

// 单个圆与一组障碍求推离（迭代直到不再重叠或达到上限）。
export function pushOutCircle(px, pz, radius, colliders, maxIter = 4) {
  let x = px, z = pz;
  let hit = false, nx = 0, nz = 0, maxDepth = 0;
  for (let iter = 0; iter < maxIter; iter++) {
    let moved = false;
    for (const c of colliders) {
      const res = c.type === 'box' ? boxPush(x, z, radius, c) : circlePush(x, z, radius, c);
      if (!res) continue;
      x = res.px; z = res.pz;
      hit = true; moved = true;
      if (res.depth >= maxDepth) { maxDepth = res.depth; nx = res.nx; nz = res.nz; }
    }
    if (!moved) break;
  }
  return { x, z, hit, nx, nz, depth: maxDepth };
}

export function createColliderWorld({ cellSize = 32 } = {}) {
  const colliders = [];
  const grid = new Map();
  let built = false;

  function markDirty() { built = false; }
  function addCircle(x, z, r, meta = {}) {
    if (!finite(x) || !finite(z) || !finite(r) || r <= 0) return null;
    const c = { type: 'circle', x, z, r, meta };
    colliders.push(c); markDirty(); return c;
  }
  function addBox(x, z, hx, hz, yaw = 0, meta = {}) {
    if (!finite(x) || !finite(z) || !finite(hx) || !finite(hz) || hx <= 0 || hz <= 0) return null;
    const c = { type: 'box', x, z, hx, hz, yaw: finite(yaw) ? yaw : 0, meta };
    colliders.push(c); markDirty(); return c;
  }
  function addMany(list) {
    if (!Array.isArray(list)) return 0;
    let n = 0;
    for (const c of list) {
      if (!c) continue;
      if (c.type === 'box') { if (addBox(c.x, c.z, c.hx, c.hz, c.yaw, c.meta)) n++; }
      else if (c.type === 'circle') { if (addCircle(c.x, c.z, c.r, c.meta)) n++; }
    }
    return n;
  }

  function cellKey(ix, iz) { return `${ix},${iz}`; }
  function boundsOf(c) {
    if (c.type === 'circle') return { minX: c.x - c.r, maxX: c.x + c.r, minZ: c.z - c.r, maxZ: c.z + c.r };
    const co = Math.abs(Math.cos(c.yaw)), si = Math.abs(Math.sin(c.yaw));
    const ex = co * c.hx + si * c.hz, ez = si * c.hx + co * c.hz;
    return { minX: c.x - ex, maxX: c.x + ex, minZ: c.z - ez, maxZ: c.z + ez };
  }
  function build() {
    grid.clear();
    for (const c of colliders) {
      const b = boundsOf(c);
      const ix0 = Math.floor(b.minX / cellSize), ix1 = Math.floor(b.maxX / cellSize);
      const iz0 = Math.floor(b.minZ / cellSize), iz1 = Math.floor(b.maxZ / cellSize);
      for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
        const k = cellKey(ix, iz);
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(c);
      }
    }
    built = true;
  }
  function query(x, z, r, out = []) {
    if (!built) build();
    out.length = 0;
    if (!finite(x) || !finite(z) || !finite(r) || r < 0) return out;
    const ix0 = Math.floor((x - r) / cellSize), ix1 = Math.floor((x + r) / cellSize);
    const iz0 = Math.floor((z - r) / cellSize), iz1 = Math.floor((z + r) / cellSize);
    const seen = new Set();
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const arr = grid.get(cellKey(ix, iz));
      if (!arr) continue;
      for (const c of arr) {
        if (seen.has(c)) continue;
        seen.add(c); out.push(c);
      }
    }
    return out;
  }

  // 点是否与任一障碍重叠（用于扫掠检测）；返回首个命中。
  function pointOverlap(x, z, radius) {
    if (!built) build();
    const near = query(x, z, radius, []);
    for (const c of near) {
      const res = c.type === 'box' ? boxPush(x, z, radius, c) : circlePush(x, z, radius, c);
      if (res) return { collider: c, ...res };
    }
    return null;
  }

  // 车辆碰撞：中心扫掠防高速穿透 + 三圆（前/中/后）推离 + 法向速度衰减。
  function resolveVehicle(car, prev = null, options = {}) {
    const radius = finite(options.radius) && options.radius > 0 ? options.radius : 1.05;
    const offsets = Array.isArray(options.offsets) ? options.offsets : [1.45, 0, -1.45];
    const restitution = finite(options.restitution) ? Math.max(0, Math.min(0.5, options.restitution)) : 0.08;
    const vel = car?.vel, pos = car?.pos, quat = car?.quat;
    if (!pos || !vel || !quat) return { hits: 0, impact: 0 };
    if (!colliders.length) return { hits: 0, impact: 0 };
    let hits = 0, impact = 0;
    const applyImpulse = (nx, nz) => {
      const vn = vel.x * nx + vel.z * nz;
      if (vn < 0) {
        impact = Math.max(impact, -vn);
        const k = (1 + restitution) * vn;
        vel.x -= k * nx; vel.z -= k * nz;
      }
    };
    // 1) 扫掠中心：高速穿过细障碍时停在接触前
    if (prev && finite(prev.x) && finite(prev.z)) {
      const dx = pos.x - prev.x, dz = pos.z - prev.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.35) {
        const steps = Math.ceil(len / 0.35);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const sx = prev.x + dx * t, sz = prev.z + dz * t;
          const hit = pointOverlap(sx, sz, radius * 0.92);
          if (hit) {
            const back = (i - 1) / steps;
            pos.x = prev.x + dx * back; pos.z = prev.z + dz * back;
            applyImpulse(hit.nx, hit.nz);
            hits++;
            break;
          }
        }
      }
    }
    // 2) 三圆静态推离（两次迭代处理夹缝）
    const q = Math.hypot(quat.x, quat.y, quat.z, quat.w) > 1e-6 ? quat : { x: 0, y: 0, z: 0, w: 1 };
    const fx = 2 * (q.x * q.z + q.w * q.y);
    const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const flen = Math.hypot(fx, fz) || 1;
    const ux = fx / flen, uz = fz / flen;
    for (let pass = 0; pass < 6; pass++) {
      let any = false;
      for (const off of offsets) {
        const cx = pos.x + ux * off, cz = pos.z + uz * off;
        const near = query(cx, cz, radius + 1, []);
        if (!near.length) continue;
        const res = pushOutCircle(cx, cz, radius, near);
        if (!res.hit) continue;
        const ddx = res.x - cx, ddz = res.z - cz;
        pos.x += ddx; pos.z += ddz;
        applyImpulse(res.nx, res.nz);
        hits++; any = true;
      }
      if (!any) break;
    }
    return { hits, impact };
  }

  return {
    addCircle, addBox, addMany, build, query, pointOverlap, resolveVehicle,
    get count() { return colliders.length; },
    get colliders() { return colliders; },
  };
}

export function collidersForCircle(x, z, r, meta = {}) { return { type: 'circle', x, z, r, meta }; }
export function collidersForBox(x, z, hx, hz, yaw = 0, meta = {}) { return { type: 'box', x, z, hx, hz, yaw, meta }; }
