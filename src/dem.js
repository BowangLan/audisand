// Equal-mass soft spheres, in scene units and seconds. All forces and
// stiffnesses are per unit mass. The integrator uses a fixed timestep.
export const stepSeconds = 1 / 240

// A padded cell on each side lets all 27 neighbors be read without bounds
// checks. Clamping keeps a center in the grid during soft wall penetration.
export function contactGrid(min, max, diameter, capacity) {
  // A cell can be wider than a grain in a large, sparsely populated box.
  const cellSize = Math.max(diameter, ...min.map((lo, i) => (max[i] - lo) / 160))
  const [nx, ny, nz] = min.map((lo, i) => Math.ceil((max[i] - lo) / cellSize) + 2)
  const head = new Int32Array(nx * ny * nz).fill(-1)
  const next = new Int32Array(capacity)
  const offsets = []
  for (let z = -1; z <= 1; z++)
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) offsets.push(x + nx * (y + ny * z))
  function cell(x, y, z) {
    const i = Math.min(nx - 2, Math.max(1, 1 + Math.floor((x - min[0]) / cellSize)))
    const j = Math.min(ny - 2, Math.max(1, 1 + Math.floor((y - min[1]) / cellSize)))
    const k = Math.min(nz - 2, Math.max(1, 1 + Math.floor((z - min[2]) / cellSize)))
    return i + nx * (j + ny * k)
  }
  function insert(index, at) {
    next[index] = head[at]
    head[at] = index
  }
  return { head, next, offsets, cell, insert }
}

// Keep a short list of tangential spring displacements for each grain.
// Swap buffers after each substep so a broken contact forgets its history.
function contactHistory(count) {
  const head = new Int32Array(count)
  let other = new Int32Array(count * 5)
  let next = new Int32Array(other.length)
  let displacement = new Float64Array(other.length * 6)
  let used = 0
  function clear() {
    head.fill(-1)
    used = 0
  }
  function lookup(i, j) {
    for (let k = head[i]; k !== -1; k = next[k]) if (other[k] === j) return k * 6
    return -1
  }
  function add(i, j, x, y, z, rx, ry, rz) {
    if (used === other.length) {
      const grow = (a) => {
        const b = new a.constructor(a.length * 2)
        b.set(a)
        return b
      }
      other = grow(other)
      next = grow(next)
      displacement = grow(displacement)
    }
    next[used] = head[i]
    head[i] = used
    other[used] = j
    displacement[used * 6] = x
    displacement[used * 6 + 1] = y
    displacement[used * 6 + 2] = z
    displacement[used * 6 + 3] = rx
    displacement[used * 6 + 4] = ry
    displacement[used * 6 + 5] = rz
    used++
  }
  clear()
  return {
    clear,
    lookup,
    add,
    get displacement() {
      return displacement
    },
  }
}

export function granularSystem(
  centers,
  {
    radius = 0.02,
    min = [-1.8, -0.75, -1],
    max = [1.8, 1.25, 1],
    gravity = [0, -0.85, 0],
    drag = 1.1,
    friction = 0.65,
    rolling = 0.12,
  } = {},
) {
  const count = centers.length / 3
  const diameter = 2 * radius
  if (!Number.isInteger(count) || !count || !centers.every(Number.isFinite))
    throw new RangeError("Expected finite XYZ triples")
  if (
    !(diameter > 0) ||
    min.length !== 3 ||
    max.length !== 3 ||
    !min.every((lo, i) => Number.isFinite(max[i] - lo) && max[i] - lo > diameter)
  )
    throw new RangeError("Invalid grain radius or bounds")
  if (
    gravity.length !== 3 ||
    !gravity.every(Number.isFinite) ||
    ![drag, friction, rolling].every((value) => Number.isFinite(value) && value >= 0)
  )
    throw new RangeError("Invalid gravity, drag or contact coefficient")
  const dt = stepSeconds
  const stiffness = 11000,
    damping = 42
  const kt = stiffness * 0.28,
    ct = damping * 0.24
  const kr = kt * radius * radius,
    cr = ct * radius * radius
  const invInertia = 2.5 / (radius * radius)
  const rest = Float64Array.from(centers)
  const position = rest.slice()
  const velocity = new Float64Array(centers.length)
  const spin = new Float64Array(centers.length)
  const force = new Float64Array(centers.length)
  const torque = new Float64Array(centers.length)
  const fixed = new Uint8Array(count)
  const grid = contactGrid(min, max, diameter, count)
  let previous = contactHistory(count),
    current = contactHistory(count)
  let remainder = 0
  const system = {
    count,
    radius,
    min,
    max,
    position,
    velocity,
    spin,
    fixed,
    gravity,
    air: [0, 0, 0],
    drag,
    friction,
    rolling,
    step,
    advance,
    reset,
  }

  function reset(held = false) {
    position.set(rest)
    velocity.fill(0)
    spin.fill(0)
    fixed.fill(held ? 1 : 0)
    previous.clear()
    remainder = 0
  }

  // n points from j toward i. Negative j identifies a stationary wall.
  function contact(i, j, nx, ny, nz, overlap) {
    const a = 3 * i,
      b = 3 * j
    const arm = j < 0 ? radius - overlap : radius - 0.5 * overlap
    const vx = velocity[a] - (j < 0 ? 0 : velocity[b])
    const vy = velocity[a + 1] - (j < 0 ? 0 : velocity[b + 1])
    const vz = velocity[a + 2] - (j < 0 ? 0 : velocity[b + 2])
    const vn = vx * nx + vy * ny + vz * nz
    const load = stiffness * overlap - damping * vn
    if (load <= 0) return

    // Surface slip includes the angular velocity of both spheres.
    const wx = spin[a] + (j < 0 ? 0 : spin[b])
    const wy = spin[a + 1] + (j < 0 ? 0 : spin[b + 1])
    const wz = spin[a + 2] + (j < 0 ? 0 : spin[b + 2])
    const ux = vx - vn * nx + arm * (ny * wz - nz * wy)
    const uy = vy - vn * ny + arm * (nz * wx - nx * wz)
    const uz = vz - vn * nz + arm * (nx * wy - ny * wx)
    const k = previous.lookup(i, j)
    const memory = previous.displacement
    let sx = k < 0 ? 0 : memory[k]
    let sy = k < 0 ? 0 : memory[k + 1]
    let sz = k < 0 ? 0 : memory[k + 2]
    // Reproject onto the moving tangent plane before integrating slip.
    const normal = sx * nx + sy * ny + sz * nz
    sx += ux * dt - nx * normal
    sy += uy * dt - ny * normal
    sz += uz * dt - nz * normal
    let tx = -kt * sx - ct * ux,
      ty = -kt * sy - ct * uy,
      tz = -kt * sz - ct * uz
    const limit = system.friction * load
    const squared = tx * tx + ty * ty + tz * tz
    if (squared > limit * limit) {
      // Coulomb sliding. Trim the spring too, so it cannot store excess energy.
      const ratio = limit / Math.sqrt(squared)
      tx *= ratio
      ty *= ratio
      tz *= ratio
      sx = -(tx + ct * ux) / kt
      sy = -(ty + ct * uy) / kt
      sz = -(tz + ct * uz) / kt
    }
    const fx = load * nx + tx,
      fy = load * ny + ty,
      fz = load * nz + tz
    const ax = arm * (nz * ty - ny * tz)
    const ay = arm * (nx * tz - nz * tx)
    const az = arm * (ny * tx - nx * ty)
    // Irregular grains resist both rolling and twisting. Store the elastic
    // relative rotation so a small torque can be supported at rest.
    const rx = spin[a] - (j < 0 ? 0 : spin[b])
    const ry = spin[a + 1] - (j < 0 ? 0 : spin[b + 1])
    const rz = spin[a + 2] - (j < 0 ? 0 : spin[b + 2])
    let mx = kr * ((k < 0 ? 0 : memory[k + 3]) + dt * rx) + cr * rx
    let my = kr * ((k < 0 ? 0 : memory[k + 4]) + dt * ry) + cr * ry
    let mz = kr * ((k < 0 ? 0 : memory[k + 5]) + dt * rz) + cr * rz
    const maxMoment = system.rolling * radius * load
    const moment2 = mx * mx + my * my + mz * mz
    if (moment2 > maxMoment * maxMoment) {
      const ratio = maxMoment / Math.sqrt(moment2)
      mx *= ratio
      my *= ratio
      mz *= ratio
    }
    current.add(i, j, sx, sy, sz, (mx - cr * rx) / kr, (my - cr * ry) / kr, (mz - cr * rz) / kr)
    force[a] += fx
    force[a + 1] += fy
    force[a + 2] += fz
    torque[a] += ax - mx
    torque[a + 1] += ay - my
    torque[a + 2] += az - mz
    if (j >= 0) {
      force[b] -= fx
      force[b + 1] -= fy
      force[b + 2] -= fz
      torque[b] += ax + mx
      torque[b + 1] += ay + my
      torque[b + 2] += az + mz
    }
  }

  function step() {
    force.fill(0)
    torque.fill(0)
    current.clear()
    grid.head.fill(-1)
    for (let i = 0; i < count; i++) {
      const a = 3 * i
      const x = position[a],
        y = position[a + 1],
        z = position[a + 2]
      if (!fixed[i]) {
        if (x < min[0] + radius) contact(i, -1, 1, 0, 0, min[0] + radius - x)
        if (x > max[0] - radius) contact(i, -2, -1, 0, 0, x - max[0] + radius)
        if (y < min[1] + radius) contact(i, -3, 0, 1, 0, min[1] + radius - y)
        if (y > max[1] - radius) contact(i, -4, 0, -1, 0, y - max[1] + radius)
        if (z < min[2] + radius) contact(i, -5, 0, 0, 1, min[2] + radius - z)
        if (z > max[2] - radius) contact(i, -6, 0, 0, -1, z - max[2] + radius)
      }
      const at = grid.cell(x, y, z)
      // Insert after querying so every pair is processed exactly once.
      for (let n = 0; n < 27; n++) {
        for (let j = grid.head[at + grid.offsets[n]]; j >= 0; j = grid.next[j]) {
          if (fixed[i] && fixed[j]) continue
          const b = 3 * j
          const dx = x - position[b],
            dy = y - position[b + 1],
            dz = z - position[b + 2]
          const d2 = dx * dx + dy * dy + dz * dz
          if (d2 >= diameter * diameter) continue
          const d = Math.sqrt(d2)
          if (d === 0) contact(i, j, 1, 0, 0, diameter)
          else contact(i, j, dx / d, dy / d, dz / d, diameter - d)
        }
      }
      grid.insert(i, at)
    }
    const old = previous
    previous = current
    current = old
    for (let i = 0; i < count; i++) {
      if (fixed[i]) continue
      for (let axis = 0; axis < 3; axis++) {
        const a = i * 3 + axis
        velocity[a] +=
          dt * (force[a] + system.gravity[axis] + system.drag * (system.air[axis] - velocity[a]))
        spin[a] += dt * torque[a] * invInertia
        position[a] += dt * velocity[a]
      }
    }
  }

  // Bound catch-up work on slow displays without stretching the contact timestep.
  function advance(seconds, beforeStep) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError("Invalid step duration")
    remainder = Math.min(remainder + seconds, 12 * dt)
    while (remainder >= dt - 1e-12) {
      beforeStep?.(dt)
      step()
      remainder -= dt
    }
  }
  return system
}
