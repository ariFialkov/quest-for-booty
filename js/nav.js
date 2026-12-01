// Local steering shared by the harbour crew and battle units: walk toward a goal while sliding around
// round obstacles (deck assets, masts, the bridge) instead of passing through them.
/**
 * Moves p ({x, z}) toward (gx, gz) by speed*dt. obs: [{x, z, r}]; skip: an obstacle to ignore (e.g. the thing
 * being attacked); bias: +1 / -1, which way this walker prefers to go round when it is a toss-up.
 * Returns the heading (radians) actually taken, or null if already there.
 */
export function steerMove(p, gx, gz, speed, dt, obs, skip = null, bias = 1) {
  let dx = gx - p.x, dz = gz - p.z; const d = Math.hypot(dx, dz);
  if (d < 1e-3) return null;
  dx /= d; dz /= d;
  let ax = 0, az = 0;
  for (const o of obs) {
    if (o === skip || o.dead) continue;
    const ox = p.x - o.x, oz = p.z - o.z, od = Math.hypot(ox, oz), rr = o.r + 0.3, reach = rr + 0.75;
    if (od > reach || od < 1e-4 || d < od - o.r) continue;                 // far away, or the goal is nearer than the obstacle
    if (-(ox * dx + oz * dz) < -0.15) continue;                            // already past it
    const w = (reach - od) / 0.75, nx = ox / od, nz = oz / od, tx = -nz, tz = nx, dot = tx * dx + tz * dz, sg = Math.abs(dot) < 0.2 ? bias : Math.sign(dot);
    ax += nx * w * 0.8 + tx * sg * w * 1.3; az += nz * w * 0.8 + tz * sg * w * 1.3;
  }
  const vx = dx + ax, vz = dz + az, vl = Math.hypot(vx, vz) || 1, st = Math.min(d, speed * dt);
  p.x += vx / vl * st; p.z += vz / vl * st;
  pushOut(p, obs, skip);
  return Math.atan2(vx, vz);
}
/** Hard constraint: never stand inside an obstacle. */
export function pushOut(p, obs, skip = null, pad = 0.24) {
  for (const o of obs) {
    if (o === skip || o.dead) continue;
    const ox = p.x - o.x, oz = p.z - o.z, od = Math.hypot(ox, oz), rr = o.r + pad;
    if (od < rr) { if (od < 1e-4) { p.x += rr; continue; } p.x = o.x + ox / od * rr; p.z = o.z + oz / od * rr; }
  }
}
/** True if the straight line a->b passes through any obstacle (used for cover from gunfire). */
export function blocked(ax, az, bx, bz, obs, pad = 0) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
  for (const o of obs) {
    if (o.dead) continue;
    const t = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / L2));
    if (t > 0.03 && t < 0.97 && Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) < o.r + pad) return o;
  }
  return null;
}
