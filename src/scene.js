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
      baseColor: [0.68, 0.31, 0.112],
      ambient: 0.192,
      shininess: 42,
      sparkleExponent: 22,
      sparkleColor: [1, 0.8, 0.46],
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
      baseColor: [0.052, 0.19, 0.25],
      lightColor: [1, 0.59, 0.215],
      sparkleColor: [1, 0.76, 0.39],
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
    baseColor: [0.036, 0.22, 0.28],
    lightColor: [0.79, 0.31, 0.103],
    highlightColor: [1, 0.68, 0.37],
  })
  const streams = environment(1, 151000, {
    baseColor: [0.9, 0.14, 0.055],
    lightColor: [1, 0.58, 0.205],
    highlightColor: [0.07, 0.47, 0.58],
  })
  const dust = environment(2, 39000, {
    baseColor: [0.16, 0.45, 0.62],
    lightColor: [1, 0.61, 0.27],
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
