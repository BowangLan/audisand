import { expect, test } from "bun:test"
import { particleMaterial, materialBinder } from "../src/material.js"
import {
  particleObject,
  surfaceGeometry,
  volumeGeometry,
  seedGeometry,
  seededRandom,
  rotationMatrix,
} from "../src/particles.js"
import { audisand } from "../src/scene.js"
import { rings } from "../examples/rings.js"

const plane = (u, v) => [u, v, 0]

test("surface attributes include defaults, orientation, pattern and motion weight", () => {
  const { data, sizes, count } = surfaceGeometry(
    [
      { sample: plane, count: 1 },
      { sample: (u, v) => [u, v, 0, 0.75, 0.5], count: 1, flip: true, weight: 1 },
    ],
    () => 0.25,
  )
  expect(sizes).toEqual([3, 2, 3, 1, 1])
  expect(count).toBe(2)
  expect([...data.slice(0, 10)]).toEqual([0.25, 0.25, 0, 0, 1, 0, 0, 1, 0.25, 0])
  expect([...data.slice(13, 15)]).toEqual([0.75, 0.5])
  expect([...data.slice(17)]).toEqual([-1, 0.25, 1])
})

test("finite differences stay on the patch and preserve normals at either edge", () => {
  const sample = (u, v) => {
    expect(Math.max(u, v)).toBeLessThanOrEqual(1)
    return plane(u, v)
  }
  const geometry = surfaceGeometry([{ sample, count: 1, mapU: () => 1 }], () => 0.5)
  expect(geometry.data[7]).toBe(1)
})

test("volume grains span each section and reconstruct its center and boundary", () => {
  const sample = (u, v) => [u, 2 + Math.cos(2 * Math.PI * v), Math.sin(2 * Math.PI * v), 0.3]
  const patches = [{ sample, count: 1024, part: 2, flip: true }]
  const random = seededRandom(23)
  const { data, sizes, count } = volumeGeometry(patches, random)
  expect(sizes).toEqual([3, 2, 3, 1, 1, 4])
  expect(data).toEqual(volumeGeometry(patches, seededRandom(23)).data)
  const reference = seededRandom(23)
  surfaceGeometry(patches, reference)
  expect(random()).toBe(reference())
  let inner = 0,
    outer = 0
  for (let i = 0; i < data.length; i += 14) {
    const [x, y, z, highlight, brightness, dx, dy, dz, seed, part, fraction] = data.subarray(
      i,
      i + 14,
    )
    expect([highlight, brightness, part]).toEqual([Math.fround(0.3), 1, 2])
    expect(dx).toBe(0)
    const [nx, ny, nz] = data.subarray(i + 11, i + 14)
    expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 6)
    expect(ny * dy + nz * dz).toBeCloseTo(1, 5)
    expect(y - fraction * dy).toBeCloseTo(2, 6)
    expect(z - fraction * dz).toBeCloseTo(0, 6)
    expect(Math.hypot(dy, dz)).toBeCloseTo(1, 6)
    expect(Math.min(x, seed, fraction)).toBeGreaterThanOrEqual(0)
    expect(Math.max(x, seed, fraction)).toBeLessThanOrEqual(1)
    if (fraction < 0.5) inner++
    if (fraction > 0.9) outer++
  }
  expect(inner / count).toBeGreaterThan(0.13)
  expect(outer / count).toBeGreaterThan(0.23)
})

test("geometry is reproducible and object draw counts respect buffer capacity", () => {
  const seeds = seedGeometry(3, seededRandom(42))
  expect(seeds.data).toEqual(seedGeometry(3, seededRandom(42)).data)
  expect(seeds.data.length).toBe(12)
  expect(() => particleObject({ geometry: seeds })).toThrow("vertex shader")
  const geometry = surfaceGeometry([{ sample: plane, count: 3 }])
  expect(() => particleObject({ geometry, count: 4 })).toThrow("capacity")
  expect(() => surfaceGeometry([{ sample: plane, count: 0.1 }])).toThrow()
  expect(() =>
    particleObject({
      geometry: { ...geometry, sizes: [1, 1, 1, 1, 1, 1, 1] },
      vertex: "custom",
      dynamics: "update",
    }),
  ).toThrow("attributes 6 and 7")
})

test("material construction validates options and isolates color arrays", () => {
  const a = particleMaterial()
  const b = particleMaterial({ ...a, reflectivity: 0 })
  const red = a.baseColor[0]
  expect(red).toBeGreaterThan(0)
  b.baseColor[0] = 0
  expect(a.baseColor[0]).toBe(red)
  expect(b.reflectivity).toBe(0)
  for (const invalid of [
    { baseColor: [1] },
    { opacity: 2 },
    { shininess: 0 },
    { size: NaN },
    { typo: true },
  ]) {
    expect(() => particleMaterial(invalid)).toThrow()
  }
})

test("one program binds current material values and skips inactive uniforms", () => {
  const calls = []
  const record = (location, value) => calls.push([location, value])
  const bind = materialBinder(
    { uniform1f: record, uniform3fv: record },
    {
      "uMaterial.color": 0,
      "uMaterial.size": 1,
    },
  )
  const a = particleMaterial()
  bind(a)
  a.size = 2
  bind(a)
  bind(particleMaterial({ color: [1, 0, 0] }))
  expect(calls).toEqual([
    [0, [1, 1, 1]],
    [1, 1],
    [0, [1, 1, 1]],
    [1, 2],
    [0, [1, 0, 0]],
    [1, 1],
  ])
})

test("the example shares geometry and shader while keeping independent materials and poses", () => {
  const [a, b] = rings()
  expect(a.geometry).toBe(b.geometry)
  expect(a.vertex).toBe(b.vertex)
  expect(a.material).not.toBe(b.material)
  expect(a.rotation).not.toEqual(b.rotation)
  const rotation = rotationMatrix([0, 0, Math.PI / 2])
  expect(rotation[0]).toBeCloseTo(0)
  expect(rotation[1]).toBeCloseTo(1)
})

test("Audisand shares the seed buffer and preserves the draw order and pass membership", () => {
  const objects = audisand()
  expect(objects.map((o) => o.count)).toEqual([98000, 331100, 350000, 151000, 39000])
  expect(objects.filter((o) => o.packed)).toEqual(objects.slice(0, 2))
  expect(objects.filter((o) => o.erodes)).toEqual(objects.slice(0, 2))
  expect(new Set(objects.map((o) => o.geometry)).size).toBe(2)
  expect(new Set(objects.map((o) => o.vertex)).size).toBe(3)
  const whale = objects[1]
  expect(objects.filter((o) => o.dynamics)).toEqual([whale])
  const { data } = whale.geometry
  expect(data.every(Number.isFinite)).toBe(true)
  // Check the torso, flippers, flukes and dorsal fin independently.
  const inner = [0, 0, 0, 0]
  const total = [0, 0, 0, 0]
  for (let i = 0; i < data.length; i += 14) {
    const part = data[i + 9]
    total[part]++
    if (data[i + 10] < 0.5) inner[part]++
  }
  expect(total).toEqual([250000, 42000, 30600, 8500])
  expect(inner.every((n, part) => n > 0.15 * total[part])).toBe(true)
})
