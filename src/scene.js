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
      baseColor: oklch(0.45, 0.155, 37),
      undersideColor: oklch(0.68, 0.12, 211),
      lightColor: oklch(0.77, 0.17, 59),
      highlightColor: oklch(0.915, 0.09, 82),
      sparkleColor: oklch(0.65, 0.177, 49),
      dustColor: oklch(0.62, 0.216, 36),
      dustLightColor: oklch(0.855, 0.13, 75),
      diffuse: 0.46,
      shininess: 42,
      sparkleExponent: 22,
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
      baseColor: oklch(0.295, 0.054, 230),
      lightColor: oklch(0.77, 0.17, 58),
      sparkleColor: oklch(0.85, 0.14, 76),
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
    baseColor: oklch(0.32, 0.06, 225),
    lightColor: oklch(0.585, 0.185, 41),
    highlightColor: oklch(0.815, 0.145, 63),
  })
  const streams = environment(1, 151000, {
    baseColor: oklch(0.595, 0.24, 30),
    lightColor: oklch(0.765, 0.17, 57),
    highlightColor: oklch(0.535, 0.105, 223),
  })
  const dust = environment(2, 39000, {
    baseColor: oklch(0.53, 0.112, 239),
    lightColor: oklch(0.78, 0.16, 58),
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
