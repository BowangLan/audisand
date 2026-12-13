import { particleObject, surfaceGeometry } from "../src/particles.js"
import { particleMaterial } from "../src/material.js"

// Import rings as createObjects in src/main.js to try this with the usual camera and wind controls.
export function rings() {
  const geometry = surfaceGeometry([
    {
      count: 60000,
      sample(u, v) {
        const a = u * Math.PI * 2
        const b = v * Math.PI * 2
        const r = 0.38 + 0.12 * Math.cos(b)
        return [r * Math.cos(a), r * Math.sin(a), 0.12 * Math.sin(b)]
      },
    },
  ])
  const copper = particleMaterial({ reflectivity: 1.5, shininess: 36, sparkle: 1.3 })
  const frost = particleMaterial({
    baseColor: [0.08, 0.24, 0.38],
    lightColor: [0.48, 0.82, 1],
    highlightColor: [0.9, 1, 1],
    reflectivity: 0.25,
    sparkle: 0.15,
  })
  return [
    particleObject({
      geometry,
      material: copper,
      position: [-0.58, 0, 0],
      rotation: [0.3, 0.45, 0],
    }),
    particleObject({
      geometry,
      material: frost,
      position: [0.58, 0, 0],
      rotation: [-0.3, -0.45, 0],
    }),
  ]
}
