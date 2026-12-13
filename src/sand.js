import { contactGrid, granularSystem } from "./dem.js"
import { particleObject, rotationMatrix, seededRandom } from "./particles.js"
import { particleMaterial } from "./material.js"
import { sphereVertex, sphereFragment } from "./sand-shaders.js"
import { torsoInterior } from "./whale.js"

// Use the detailed skin as candidates first, preserving the fins, eye and
// throat markings. Then fill the torso. Each accepted center gets its own
// sphere, including the initially invisible interior.
function packWhale(geometry) {
  const radius = 0.0155
  const min = [-1.76, -0.76, -1.05],
    max = [1.76, 1.2, 1.05]
  const diameter = radius * 2
  const interiorSamples = 50000
  const grid = contactGrid(min, max, diameter, Math.ceil(geometry.count / 5) + interiorSamples)
  const m = rotationMatrix([0, -0.21, 0.23])
  const random = seededRandom(313)
  const centers = [],
    colors = []
  function place(x, y, z, underside, gleam, shade) {
    const px = m[0] * x + m[3] * y + m[6] * z
    const py = m[1] * x + m[4] * y + m[7] * z + 0.115
    const pz = m[2] * x + m[5] * y + m[8] * z
    const at = grid.cell(px, py, pz)
    for (const offset of grid.offsets) {
      for (let i = grid.head[at + offset]; i >= 0; i = grid.next[i]) {
        const dx = px - centers[3 * i],
          dy = py - centers[3 * i + 1],
          dz = pz - centers[3 * i + 2]
        if (dx * dx + dy * dy + dz * dz < diameter * diameter) return
      }
    }
    grid.insert(centers.length / 3, at)
    centers.push(px, py, pz)
    colors.push(underside, gleam, shade, random())
  }
  const { data } = geometry
  // Every fifth surface sample is enough to resolve the coarse packing.
  for (let p = 0; p < data.length; p += 5 * 10)
    place(data[p], data[p + 1], data[p + 2], -data[p + 6], data[p + 3], data[p + 4])
  const skinCount = centers.length / 3
  for (let i = 0; i < interiorSamples; i++) {
    const [x, y, z] = torsoInterior(random)
    place(x, y, z, -y * 3, 0, 1)
  }
  const physics = granularSystem(centers, { radius, min, max, rolling: 0.22 })
  physics.reset(true)
  return { physics, colors, skinCount }
}

// The brush is a cylinder along the same ray used by the lens. Apply a
// localized force to free grains and remove the support from touched ones.
function brushForce(physics, brush, { matrix, eye }) {
  const ray = eye.map((_, i) => matrix[i] * brush[0] + matrix[i + 3] * brush[1] - matrix[i + 6])
  const length = Math.hypot(...ray)
  const [rx, ry, rz] = ray.map((x) => x / length)
  const { position, velocity, fixed } = physics
  return (dt) => {
    for (let i = 0; i < position.length; i += 3) {
      const x = position[i] - eye[0],
        y = position[i + 1] - eye[1],
        z = position[i + 2] - eye[2]
      const along = x * rx + y * ry + z * rz
      if (along < 0) continue
      const dx = x - along * rx,
        dy = y - along * ry,
        dz = z - along * rz
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 >= 0.19 ** 2) continue
      fixed[i / 3] = 0
      const impulse = dt * brush[2] * (1 - d2 / 0.19 ** 2)
      velocity[i] += impulse * (52 * dx - 3 * velocity[i])
      velocity[i + 1] += impulse * (52 * dy + 4 - 3 * velocity[i + 1])
      velocity[i + 2] += impulse * (52 * dz - 3 * velocity[i + 2])
    }
  }
}

// Bin the centers along the light direction onto the floor. A soft 3x3
// shadow estimate darkens grains inside the pile without a GPU readback.
function lightField({ count, position, radius, min, max }) {
  const spacing = radius * 2
  const span = (axis, slope) =>
    Math.ceil((max[axis] - min[axis] + slope * (max[1] - min[1])) / spacing) + 4
  const width = span(0, 0.65),
    height = span(2, 0.26)
  const heights = new Float32Array(width * height)
  const cells = new Uint32Array(count)
  const visibility = new Float32Array(count)
  return () => {
    heights.fill(-Infinity)
    for (let i = 0; i < count; i++) {
      const y = position[i * 3 + 1]
      const x = position[i * 3] - min[0] + 0.65 * (max[1] - y)
      const z = position[i * 3 + 2] - min[2] + 0.26 * (max[1] - y)
      const cell = 2 + Math.floor(x / spacing) + width * (2 + Math.floor(z / spacing))
      cells[i] = cell
      heights[cell] = Math.max(heights[cell], y)
    }
    for (let i = 0; i < count; i++) {
      let blocked = 0
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const dy = heights[cells[i] + dz * width + dx] - position[i * 3 + 1]
          blocked += Math.max(0, Math.min(1, dy / spacing - 0.35))
        }
      visibility[i] = 1 - blocked / 9
    }
    return visibility
  }
}

export function sandWhale(surface) {
  const { physics, colors, skinCount } = packWhale(surface)
  const { count, radius, position, fixed } = physics
  const light = lightField(physics)
  const data = new Float32Array(9 * count)
  const geometry = { data, count, sizes: [4, 4, 1], version: 0 }
  const object = particleObject({
    geometry,
    vertex: sphereVertex,
    fragment: sphereFragment,
    additive: false,
    erodes: false,
    material: particleMaterial({ shininess: 19, reflectivity: 0.42, sparkle: 1.15 }),
  })
  const releaseAt = new Float32Array(count)
  let lastRelease = 0
  for (let i = 0; i < count; i++) {
    data[i * 9 + 3] = radius
    for (let j = 0; j < 4; j++) data[i * 9 + 4 + j] = colors[i * 4 + j]
    releaseAt[i] = Math.max(0, 0.92 + position[i * 3] * 0.66 + 0.18 * (colors[i * 4 + 3] - 0.5))
    lastRelease = Math.max(lastRelease, releaseAt[i])
  }
  function publish() {
    const visibility = light()
    for (let i = 0; i < count; i++) {
      data[9 * i] = position[3 * i]
      data[9 * i + 1] = position[3 * i + 1]
      data[9 * i + 2] = position[3 * i + 2]
      data[9 * i + 8] = visibility[i]
    }
    geometry.version++
  }
  let elapsed = null,
    disturbed = false
  function reset() {
    physics.reset(true)
    elapsed = null
    disturbed = false
    publish()
  }
  function drop() {
    elapsed = 0
  }
  function advance(seconds, state, camera) {
    const brush = state.brush[2] > 0.01 ? brushForce(physics, state.brush, camera) : null
    if (brush) disturbed = true
    if (elapsed === null && !disturbed) return
    physics.air[0] = -0.11 * state.wind * Math.max(1, Math.abs(state.wind))
    physics.advance(seconds, (dt) => {
      if (elapsed !== null && elapsed < lastRelease) {
        elapsed += dt
        for (let i = 0; i < count; i++) if (elapsed >= releaseAt[i]) fixed[i] = 0
      }
      brush?.(dt)
    })
    publish()
  }
  publish()
  return {
    physics,
    object,
    skinCount,
    advance,
    drop,
    reset,
    get dropped() {
      return elapsed !== null
    },
  }
}
