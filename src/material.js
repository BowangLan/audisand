// RGB is in the shader's working space, before exposure, bloom and tone mapping.
// Keeping the schema here also gives every program the same uniform names.
const defaults = {
  color: [1, 1, 1],
  size: 1,
  opacity: 1,
  emission: 1,
  sparkle: 1,
  sparkleSpeed: 1,
  falloff: 3.4,
  baseColor: [0.57, 0.185, 0.062],
  undersideColor: [0.155, 0.66, 0.74],
  lightColor: [1, 0.59, 0.205],
  highlightColor: [1, 0.868, 0.625],
  sparkleColor: [0.85, 0.42, 0.14],
  dustColor: [0.89, 0.29, 0.104],
  dustLightColor: [1, 0.77, 0.44],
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
