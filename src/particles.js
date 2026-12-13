import { particleMaterial } from "./material.js"
import { surfaceVertex, grainFragment } from "./shaders.js"

export function seededRandom(seed = 225) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function checkCount(count) {
  if (!Number.isSafeInteger(count) || count <= 0)
    throw new RangeError("Expected a positive particle count")
}

export function seedGeometry(count, random = seededRandom()) {
  checkCount(count)
  return { data: Float32Array.from({ length: count * 4 }, random), sizes: [4], count }
}

function patchCount(patches) {
  let count = 0
  for (const patch of patches) {
    checkCount(patch.count)
    count += patch.count
  }
  checkCount(count)
  return count
}

// Both samplers use the slope of the patch to estimate light reaching a grain.
function patchNormal(sample, u, v, p, flip) {
  const du = u > 0.9999 ? -0.0001 : 0.0001
  const dv = v > 0.9999 ? -0.0001 : 0.0001
  const b = sample(u + du, v)
  const c = sample(u, v + dv)
  const dx = b[0] - p[0],
    dy = b[1] - p[1],
    dz = b[2] - p[2]
  const ex = c[0] - p[0],
    ey = c[1] - p[1],
    ez = c[2] - p[2]
  const nx = dy * ez - dz * ey
  const ny = dz * ex - dx * ez
  const nz = dx * ey - dy * ex
  const length = ((flip ? -1 : 1) * Math.sign(du * dv)) / Math.max(1e-14, Math.hypot(nx, ny, nz))
  return [nx * length, ny * length, nz * length]
}

// Fill closed cross-sections along their diameters. Keep the radius vector
// and fraction so a moving grain can circulate around its own centerline.
export function volumeGeometry(patches, random = seededRandom()) {
  const count = patchCount(patches)
  const data = new Float32Array(count * 14)
  // A separate stream keeps downstream scene seeds identical to surface sampling.
  const depth = seededRandom(836)
  let offset = 0
  for (const { sample, count, flip, part = 0, mapU, mapSection } of patches) {
    for (let i = 0; i < count; i++) {
      let u = mapU ? mapU(random(), random) : random()
      let v = random()
      if (mapSection) [u, v] = mapSection(u, v, depth)
      const a = sample(u, v)
      const b = sample(u, (v + 0.5) % 1)
      // Uniform cross-sectional area, plus a loose outer band for markings.
      const fraction = depth() < 0.72 ? Math.sqrt(depth()) : 0.82 + 0.18 * depth()
      for (let k = 0; k < 3; k++) {
        const radial = (a[k] - b[k]) * 0.5
        data[offset + k] = a[k] - radial * (1 - fraction)
        data[offset + 5 + k] = radial
      }
      data[offset + 3] = a[3] ?? 0
      data[offset + 4] = a[4] ?? 1
      data[offset + 8] = random()
      data[offset + 9] = part
      data[offset + 10] = fraction
      data.set(patchNormal(sample, u, v, a, flip), offset + 11)
      offset += 14
    }
  }
  return { data, count, sizes: [3, 2, 3, 1, 1, 4] }
}

// A patch maps (u,v) to [x,y,z, optional highlight, optional brightness].
// The tangent cross product points outwards unless the patch requests a flip.
export function surfaceGeometry(patches, random = seededRandom()) {
  const count = patchCount(patches)
  const sizes = [3, 2, 3, 1, 1]
  const data = new Float32Array(count * 10)
  let offset = 0
  for (const { sample, count, flip, weight = 0, mapU } of patches) {
    for (let i = 0; i < count; i++) {
      const u = mapU ? mapU(random(), random) : random()
      const v = random()
      const p = sample(u, v)
      const [nx, ny, nz] = patchNormal(sample, u, v, p, flip)
      data.set([p[0], p[1], p[2], p[3] ?? 0, p[4] ?? 1, nx, ny, nz, random(), weight], offset)
      offset += 10
    }
  }
  return { data, sizes, count }
}

const defaultVertex = surfaceVertex()

export function particleObject({
  geometry,
  material = particleMaterial(),
  vertex = defaultVertex,
  fragment = grainFragment,
  dynamics = null,
  additive = true,
  count = geometry.count,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  visible = true,
  packed = true,
  erodes = true,
  shedding = 0,
  layer = 0,
}) {
  checkCount(count)
  if (vertex === defaultVertex && geometry.sizes.length !== 5)
    throw new TypeError("This geometry requires a custom vertex shader")
  if (dynamics && geometry.sizes.length > 6)
    throw new TypeError("Particle dynamics reserves attributes 6 and 7 for position and velocity")
  if (count > geometry.count) throw new RangeError("Particle count exceeds geometry capacity")
  if (!(scale > 0 && Number.isFinite(scale))) throw new RangeError("Expected positive scale")
  return {
    geometry,
    material,
    vertex,
    fragment,
    dynamics,
    additive,
    count,
    position,
    rotation,
    scale,
    visible,
    packed,
    erodes,
    shedding,
    layer,
  }
}

// Column-major, local X then Y then Z, in radians.
export function rotationMatrix([x, y, z]) {
  const cx = Math.cos(x),
    sx = Math.sin(x)
  const cy = Math.cos(y),
    sy = Math.sin(y)
  const cz = Math.cos(z),
    sz = Math.sin(z)
  return [
    cz * cy,
    sz * cy,
    -sy,
    cz * sy * sx - sz * cx,
    sz * sy * sx + cz * cx,
    cy * sx,
    cz * sy * cx + sz * sx,
    sz * sy * cx - cz * sx,
    cy * cx,
  ]
}
