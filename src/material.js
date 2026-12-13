import { oklch } from "./color.js"

// oklch() returns the same RGB triples accepted by the material API.
// Keeping the schema here also gives every program the same uniform names.
const defaults = {
  color: oklch(1, 0, 0),
  size: 1,
  opacity: 1,
  emission: 1,
  sparkle: 1,
  sparkleSpeed: 1,
  falloff: 3.4,
  baseColor: oklch(0.49, 0.171, 36),
  undersideColor: oklch(0.73, 0.13, 206),
  lightColor: oklch(0.77, 0.18, 62),
  highlightColor: oklch(0.91, 0.128, 90),
  sparkleColor: oklch(0.69, 0.191, 49),
  dustColor: oklch(0.635, 0.226, 34),
  dustLightColor: oklch(0.855, 0.16, 83),
  ambient: 0.115,
  diffuse: 0.7,
  reflectivity: 1,
  shininess: 13,
  rim: 1,
  grainVariation: 1,
  sizeVariation: 0.94,
  sparkleExponent: 9,
}

export function particleMaterial(options = {}) {
  for (const key of Object.keys(options)) {
    if (!Object.hasOwn(defaults, key)) throw new TypeError(`Unknown material property: ${key}`)
  }
  const material = {}
  for (const [key, fallback] of Object.entries(defaults)) {
    const value = Object.hasOwn(options, key) ? options[key] : fallback
    if (Array.isArray(fallback)) {
      if (!Array.isArray(value) || value.length !== 3 || !value.every(validNumber))
        throw new TypeError(`${key} must be an RGB triple`)
      material[key] = [...value]
    } else {
      if (
        !validNumber(value) ||
        ((key === "opacity" || key === "grainVariation") && value > 1) ||
        ((key === "shininess" || key === "sparkleExponent") && value === 0)
      )
        throw new RangeError(`Invalid material ${key}`)
      material[key] = value
    }
  }
  return material
}

function validNumber(value) {
  return Number.isFinite(value) && value >= 0
}

export const materialGLSL = `
struct ParticleMaterial {
${Object.entries(defaults)
  .map(([key, value]) => `  ${Array.isArray(value) ? "vec3" : "float"} ${key};`)
  .join("\n")}
};
uniform ParticleMaterial uMaterial;
`

// Cache only the fields used by each linked shader. Values remain live per draw.
export function materialBinder(gl, program) {
  const fields = []
  for (const [key, value] of Object.entries(defaults)) {
    const location = program[`uMaterial.${key}`]
    if (location != null) fields.push({ key, location, rgb: Array.isArray(value) })
  }
  return (material) => {
    for (const { key, location, rgb } of fields) {
      if (rgb) gl.uniform3fv(location, material[key])
      else gl.uniform1f(location, material[key])
    }
  }
}
