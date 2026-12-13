import { oklch } from "./color.js"
import { sandWhale } from "./sand.js"
import { bedVertex } from "./sand-shaders.js"
import { particleObject, seededRandom, seedGeometry } from "./particles.js"
import { particleMaterial } from "./material.js"
import { swimmingWhale, whaleGeometry, whaleVolume } from "./whale.js"
import { orrery, world } from "./environment.js"

export function audisand() {
  const random = seededRandom(225)
  const whale = particleObject({
    geometry: whaleVolume(random),
    ...swimmingWhale,
    shedding: 1,
    material: particleMaterial({
      baseColor: oklch(0.575, 0.166, 46),
      ambient: 0.192,
      shininess: 42,
      sparkleExponent: 22,
      sparkleColor: oklch(0.88, 0.15, 88),
    }),
  })

  // Each procedural layer reads a prefix of the same seed buffer.
  const cloud = seedGeometry(350000, random)
  const planet = particleObject({
    geometry: cloud,
    vertex: orrery,
    count: 98000,
    position: [1.12, 1.135, -1.75],
    material: particleMaterial({
      baseColor: oklch(0.305, 0.069, 246),
      lightColor: oklch(0.77, 0.18, 62),
      sparkleColor: oklch(0.85, 0.16, 82),
      sparkleExponent: 18,
    }),
  })

  function environment(layer, count, palette) {
    return particleObject({
      geometry: cloud,
      vertex: world,
      packed: false,
      erodes: false,
      layer,
      count,
      material: particleMaterial({ sparkleExponent: 16, ...palette }),
    })
  }
  const floor = environment(0, 350000, {
    baseColor: oklch(0.36, 0.075, 223),
    lightColor: oklch(0.63, 0.195, 40),
    highlightColor: oklch(0.82, 0.166, 73),
  })
  const streams = environment(1, 151000, {
    baseColor: oklch(0.62, 0.246, 28),
    lightColor: oklch(0.775, 0.176, 63),
    highlightColor: oklch(0.605, 0.116, 215),
  })
  const dust = environment(2, 39000, {
    baseColor: oklch(0.56, 0.136, 243),
    lightColor: oklch(0.78, 0.173, 64),
  })
  return [planet, whale, floor, streams, dust]
}

// Keep the sky and planet, but replace the moving shoals with the solver's
// horizontal contact plane. Only the whale participates in the simulation.
export function granularScene(objects) {
  const [planet, , floor, , dust] = objects
  const sand = sandWhale(whaleGeometry())
  const bed = { ...floor, vertex: bedVertex, position: [0, sand.physics.min[1], 0] }
  return { sand, objects: [{ ...planet, erodes: false }, sand.object, bed, dust] }
}
