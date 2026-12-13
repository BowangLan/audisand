// The film pass writes directly to an sRGB canvas. Convert palette stops once
// at setup so lighting, additive glints and bloom keep their RGB arithmetic.
function srgb(channel) {
  return channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055
}

export function oklch(lightness, chroma, hue) {
  if (
    !Number.isFinite(lightness) ||
    lightness < 0 ||
    lightness > 1 ||
    !Number.isFinite(chroma) ||
    chroma < 0 ||
    !Number.isFinite(hue)
  )
    throw new RangeError("Invalid OKLCH color")
  if (lightness === 0 || lightness === 1) return [lightness, lightness, lightness]

  const angle = ((hue % 360) * Math.PI) / 180
  const x = Math.cos(angle),
    y = Math.sin(angle)
  // OKLCH to Oklab, then through LMS to linear sRGB.
  function linear(c) {
    const a = c * x,
      b = c * y
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
  }

  // Reduce only chroma for out-of-gamut stops, keeping hue and lightness.
  let rgb = linear(chroma)
  if (!inGamut(rgb)) {
    let low = 0,
      high = Math.min(chroma, 0.4)
    for (let i = 0; i < 20; i++) {
      const mid = (low + high) / 2
      if (inGamut(linear(mid))) low = mid
      else high = mid
    }
    rgb = linear(low)
  }
  return rgb.map(srgb)
}

function inGamut(rgb) {
  return rgb.every((channel) => channel >= 0 && channel <= 1)
}

// Emit float literals in shader templates, avoiding per-pixel conversions.
export function glslOklch(lightness, chroma, hue) {
  const rgb = oklch(lightness, chroma, hue)
  return `vec3(${rgb.map((channel) => channel.toFixed(6)).join(",")})`
}
