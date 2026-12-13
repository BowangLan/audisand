// Equatorial prograde Kerr flow, in units G = M = c = 1.
export const spin = 0.9
export const horizon = 1 + Math.sqrt(1 - spin ** 2)
const z1 = 1 + Math.cbrt(1 - spin ** 2) * (Math.cbrt(1 + spin) + Math.cbrt(1 - spin))
const z2 = Math.sqrt(3 * spin ** 2 + z1 ** 2)
export const isco = 3 + z2 - Math.sqrt((3 - z1) * (3 + z1 + 2 * z2))

export function flowAt(r) {
  // Start with a circular orbit and a small inward boost for angular momentum
  // transport. Freeze both constants of motion once the flow crosses the ISCO.
  const a = spin
  const orbit = Math.max(r, isco)
  const root = Math.sqrt(orbit)
  const drift = 0.04 / root
  const boost = Math.sqrt(1 + (orbit * drift) ** 2 / (orbit ** 2 - 2 * orbit + a * a))
  const norm = boost / Math.sqrt(orbit ** 3 - 3 * orbit ** 2 + 2 * a * orbit * root)
  const energy = (orbit * root - 2 * root + a) * norm
  const momentum = (orbit ** 2 - 2 * a * root + a * a) * norm

  // Equatorial Kerr geodesic equations. Rationalize (P - sqrt(R)) / delta
  // in ingoing Kerr-Schild coordinates so the clock stays finite at capture.
  const delta = (r - horizon) * (r - 2 + horizon)
  const d = momentum - a * energy
  const p = energy * r * r - a * d
  const potential = r * r + d * d
  const inward = Math.sqrt(p * p - delta * potential)
  const q = potential / (p + inward)
  const clock = a * d + (r * r + a * a) * q + inward // r² dt/dτ

  // Local velocities for the lighting, measured in the rotating frame of
  // a zero-angular-momentum observer. At the horizon take the exterior limit.
  const circumferenceRadius = Math.sqrt(r * r + a * a + (2 * a * a) / r)
  const frameDrag = (2 * a) / (r * circumferenceRadius ** 2)
  const denominator = (energy - frameDrag * momentum) * circumferenceRadius
  return {
    dr: -inward / clock,
    dPhi: (d + a * q) / clock,
    radial: -inward / (r * denominator),
    azimuthal: (Math.sqrt(delta) * momentum) / (circumferenceRadius * denominator),
  }
}

// All tracers follow the same steady flow, rotated and staggered in time.
// Integrate backwards once from capture. Quadratic spacing in time resolves
// the fast plunge while keeping the entire trajectory in one WebGL row.
// Follow the flow out past the disk's fade at 32 gravitational radii.
export const travelTime = 3500
export function trajectory() {
  const steps = 1024
  const path = new Float32Array(4 * (steps + 1))
  let r = horizon,
    phi = 0
  for (let i = 0; i <= steps; i++) {
    const flow = flowAt(r)
    path.set([r, phi, flow.radial, flow.azimuthal], 4 * i)
    if (i === steps) break
    const dt = travelTime * ((2 * i + 1) / steps ** 2)
    const mid = flowAt(r - 0.5 * dt * flow.dr)
    r -= dt * mid.dr
    phi -= dt * mid.dPhi
  }
  return path
}

// Prescribed kinematics of the emitting plasma in a magnetized polar funnel.
// The two poles share the same height and twist. As the parabolic flow
// widens (cylindrical radius squared proportional to height), rotation slows.
export const jetTime = 56
export const jetBase = 2.08
export function jetTrajectory() {
  const steps = 256
  const path = new Float32Array(4 * (steps + 1))
  const dt = jetTime / steps
  const rotation = (0.4 * spin) / (2 * horizon) // fraction of horizon angular velocity
  const launchSpeed = 0.035
  const acceleration = 0.011
  let phi = 0
  for (let i = 0; i <= steps; i++) {
    const t = dt * i
    const speed = launchSpeed + acceleration * t
    const height = jetBase + 0.5 * (launchSpeed + speed) * t
    const omega = (rotation * jetBase) / height
    if (i) phi += 0.5 * dt * (path[4 * i - 1] + omega)
    path.set([height, phi, speed, omega], 4 * i)
  }
  return path
}
