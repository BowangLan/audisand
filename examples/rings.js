import { oklch } from "../src/color.js"
import { particleObject, surfaceGeometry } from "../src/particles.js"
import { particleMaterial } from "../src/material.js"

// In src/main.js, import rings and set setup to { createObjects: rings }.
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
    baseColor: oklch(0.385, 0.11, 255),
    lightColor: oklch(0.8, 0.14, 230),
    highlightColor: oklch(0.971, 0.048, 193),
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
