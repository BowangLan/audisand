import { expect, test } from "bun:test"
import { granularSystem, stepSeconds } from "../src/dem.js"
import { granularScene, audisand } from "../src/scene.js"

function box(centers, options = {}) {
  return granularSystem(centers, {
    radius: 0.02,
    min: [-0.3, 0, -0.3],
    max: [0.3, 0.6, 0.3],
    gravity: [0, 0, 0],
    drag: 0,
    ...options,
  })
}

test("invalid initial state and time steps are rejected", () => {
  expect(() => box([0, 0])).toThrow()
  expect(() => box([0, 0, 0], { radius: 0 })).toThrow()
  expect(() => box([0, 0, 0], { friction: -1 })).toThrow()
  expect(() => box([0, 0, 0]).advance(NaN)).toThrow()
})

test("free flight accumulates momentum at a fixed rate regardless of frame grouping", () => {
  const a = box([0, 0.3, 0], { gravity: [0, -1, 0] })
  const b = box([0, 0.3, 0], { gravity: [0, -1, 0] })
  for (let i = 0; i < 15; i++) a.advance(1 / 60)
  for (let i = 0; i < 30; i++) b.advance(1 / 120)
  expect(a.position).toEqual(b.position)
  expect(a.velocity[1]).toBeCloseTo(-0.25, 8)
  expect(a.position[1]).toBeCloseTo(0.3 - (60 * 61 * stepSeconds ** 2) / 2, 8)
  a.advance(10)
  expect(a.velocity[1]).toBeCloseTo(-0.25 - 12 * stepSeconds, 8)
})

test("an oblique pair collision conserves momentum, loses energy and transfers slip to spin", () => {
  function collide(friction) {
    const s = box([-0.021, 0.12, 0, 0.021, 0.12, 0], { friction, rolling: 0 })
    s.velocity.set([0.2, 0, 0.06, -0.2, 0, -0.06])
    for (let i = 0; i < 18; i++) s.step()
    return s
  }
  const smooth = collide(0),
    rough = collide(0.65)
  const { velocity, spin, radius } = rough
  expect(velocity[0]).toBeLessThan(0)
  expect(velocity[0] + velocity[3]).toBeCloseTo(0, 10)
  expect(velocity[2] + velocity[5]).toBeCloseTo(0, 10)
  expect(smooth.spin[1]).toBe(0)
  expect(spin[1]).toBeGreaterThan(0)
  expect(spin[1]).toBeCloseTo(spin[4], 10)
  expect(velocity[2]).toBeLessThan(smooth.velocity[2])
  const energy = (v) => v.reduce((sum, x) => sum + x * x, 0)
  expect(energy(velocity) + 0.4 * radius ** 2 * energy(spin)).toBeLessThan(
    2 * (0.2 ** 2 + 0.06 ** 2),
  )
})

test("a packing builds a stable pile with friction and spreads without it", () => {
  const centers = []
  for (let y = 0; y < 6; y++)
    for (let x = -2; x <= 2; x++)
      for (let z = -2; z <= 2; z++)
        centers.push(
          x * 0.041 + 0.003 * Math.sin(x + y),
          0.12 + y * 0.042,
          z * 0.041 + 0.003 * Math.cos(y + z),
        )
  function settle(friction) {
    const s = box(centers, { friction, gravity: [0, -0.85, 0], drag: 1.1, rolling: 0.22 })
    for (let i = 0; i < 1200; i++) s.step()
    const heights = s.position.filter((_, i) => i % 3 === 1)
    expect(Math.min(...heights)).toBeGreaterThan(s.radius * 0.95)
    expect(Math.max(...s.velocity.map(Math.abs))).toBeLessThan(0.005)
    return Math.max(...heights)
  }
  expect(settle(0.65)).toBeGreaterThan(0.08)
  expect(settle(0)).toBeLessThan(0.021)
})

test("floor contacts hold against weak wind and forget their history on reset", () => {
  const s = box([0, 0.02, 0], { gravity: [0, -0.85, 0], drag: 1.1, rolling: 0.22 })
  s.air[0] = 0.11
  function run() {
    for (let i = 0; i < 480; i++) s.step()
    return s.position.slice()
  }
  const held = run()
  expect(Math.abs(held[0])).toBeLessThan(0.001)
  s.reset()
  expect(run()).toEqual(held)
  s.reset()
  s.friction = 0
  s.air[0] = -0.11
  expect(run()[0]).toBeLessThan(-0.1)
})

test("the whale has a solid interior, local brush release, a complete drop and exact repacking", () => {
  const { sand } = granularScene(audisand())
  const { physics, object } = sand
  const initial = object.geometry.data.slice()
  expect(physics.count).toBeGreaterThan(sand.skinCount * 2)
  expect(object.count).toBe(physics.count)
  expect(physics.fixed.every(Boolean)).toBe(true)
  const camera = { eye: [0, 0, 3], matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] }
  const state = { wind: 0, brush: [0, 0, 1] }
  sand.advance(1 / 60, state, camera)
  expect(physics.fixed.some(Boolean)).toBe(true)
  expect(physics.fixed.includes(0)).toBe(true)
  expect(object.geometry.data).not.toEqual(initial)
  state.brush[2] = 0
  sand.drop()
  for (let i = 0; i < 50; i++) sand.advance(0.05, state, camera)
  expect(physics.fixed.some(Boolean)).toBe(false)
  expect(physics.position.every(Number.isFinite)).toBe(true)
  expect(object.geometry.data[1]).toBeCloseTo(physics.position[1], 5)
  sand.reset()
  expect(object.geometry.data).toEqual(initial)
  expect(physics.velocity.some(Boolean)).toBe(false)
  expect(physics.spin.some(Boolean)).toBe(false)
  expect(sand.dropped).toBe(false)
})
