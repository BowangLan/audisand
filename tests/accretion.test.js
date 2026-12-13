import { expect, test } from "bun:test"
import {
  flowAt,
  horizon,
  isco,
  jetBase,
  jetTime,
  jetTrajectory,
  spin,
  trajectory,
  travelTime,
} from "../src/accretion.js"
import { galaxy } from "../src/galaxy.js"

// Independently recover E and L from the equatorial Kerr-Schild metric
// applied to the coordinate rates, including at the event horizon.
function invariants(r) {
  const { dr, dPhi } = flowAt(r)
  const u = dr - spin * dPhi
  const h = (2 / r) * (1 + u)
  const properRate = Math.sqrt(1 - u ** 2 - (r * dPhi) ** 2 - h * (1 + u))
  return {
    energy: (1 - h) / properRate,
    angularMomentum: (r * r * dPhi - spin * (u + h)) / properRate,
  }
}

test("the disk follows prograde Kerr orbits and loses angular momentum inward", () => {
  expect(spin).toBe(0.9)
  expect(isco).toBeCloseTo(2.320883, 6)
  expect(horizon).toBeCloseTo(1.435890, 6)
  let previous = 0
  for (const r of [isco, 3, 5, 8, 13, 18, 24, 32]) {
    const { dr, dPhi } = flowAt(r)
    expect(dr).toBeLessThan(0)
    expect(-dr).toBeLessThan(0.05 * r * dPhi)
    expect(Math.abs(dPhi * (r ** 1.5 + spin) - 1)).toBeLessThan(0.01)
    const { angularMomentum } = invariants(r)
    expect(angularMomentum).toBeGreaterThan(previous)
    previous = angularMomentum
  }
})

test("the plunge joins the disk smoothly and conserves energy and angular momentum", () => {
  const entry = invariants(isco)
  expect(flowAt(isco - 1e-6).dr).toBeCloseTo(flowAt(isco + 1e-6).dr, 6)
  expect(flowAt(isco - 1e-6).dPhi).toBeCloseTo(flowAt(isco + 1e-6).dPhi, 6)
  for (const r of [2.3, 2.15, 2, 1.8, 1.6, horizon]) {
    const current = invariants(r)
    expect(current.energy).toBeCloseTo(entry.energy, 10)
    expect(current.angularMomentum).toBeCloseTo(entry.angularMomentum, 10)
  }
  expect(-flowAt(horizon).dr).toBeGreaterThan(4 * -flowAt(isco).dr)
})

test("the sampled trajectory resolves the plunge without stalls or angle wraps", () => {
  const path = trajectory()
  const steps = path.length / 4 - 1
  expect(path[0]).toBeCloseTo(horizon, 6)
  expect(path[4 * steps]).toBeGreaterThan(32) // beyond the outer fade
  expect(path.every(Number.isFinite)).toBe(true)
  for (let i = 1; i <= steps; i++) {
    const k = i * 4
    const dt = travelTime * ((i / steps) ** 2 - ((i - 1) / steps) ** 2)
    const { dr, dPhi } = flowAt((path[k] + path[k - 4]) / 2)
    expect(Math.abs((path[k - 4] - path[k]) / dt / dr - 1)).toBeLessThan(0.002)
    expect(Math.abs((path[k - 3] - path[k + 1]) / dt / dPhi - 1)).toBeLessThan(0.002)
    expect(Math.hypot(path[k + 2], path[k + 3])).toBeLessThan(1)
  }
})

test("the jets launch outside the horizon, accelerate and rotate more slowly as they spread", () => {
  const path = jetTrajectory()
  const dt = jetTime / (path.length / 4 - 1)
  expect(path[0]).toBeCloseTo(jetBase)
  expect(jetBase).toBeGreaterThan(horizon)
  for (let i = 4; i < path.length; i += 4) {
    const [height, phi, speed, omega] = path.subarray(i, i + 4)
    expect(height).toBeGreaterThan(path[i - 4])
    expect(speed).toBeGreaterThan(path[i - 2])
    expect(omega).toBeLessThan(path[i - 1])
    expect((height - path[i - 4]) / dt).toBeCloseTo((speed + path[i - 2]) / 2, 4)
    expect((phi - path[i - 3]) / dt).toBeCloseTo((omega + path[i - 1]) / 2, 4)
    const radius = 0.8 * Math.sqrt(height / jetBase)
    expect(Math.hypot(speed, radius * omega, (0.5 * radius * speed) / height)).toBeLessThan(1)
  }
})

test("the disk and jets share their axis and use separate trajectory tables", () => {
  const [, disk, jets] = galaxy()
  expect(jets.rotation).toBe(disk.rotation)
  expect(disk.geometry.lookup).toEqual(trajectory())
  expect(jets.geometry.lookup).toEqual(jetTrajectory())
})
