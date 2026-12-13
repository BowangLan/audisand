import { expect, test } from "bun:test"
import { glslOklch, oklch } from "../src/color.js"

test("OKLCH stops convert to sRGB for both materials and shader constants", () => {
  // sRGB #336699
  const blue = [0.499314453, 0.09866436, 250.433054]
  const rgb = oklch(...blue)
  expect(rgb[0]).toBeCloseTo(0.2, 6)
  expect(rgb[1]).toBeCloseTo(0.4, 6)
  expect(rgb[2]).toBeCloseTo(0.6, 6)
  expect(glslOklch(...blue)).toBe("vec3(0.200000,0.400000,0.600000)")
  expect(oklch(0, 0, 0)).toEqual([0, 0, 0])
  expect(oklch(1, 0, 0)).toEqual([1, 1, 1])
})

test("excess chroma at the lightness and hue of sRGB red maps back to red", () => {
  const [r, g, b] = oklch(0.62795536, 0.5, 29.23389)
  expect(r).toBeCloseTo(1, 5)
  expect(g).toBeCloseTo(0, 5)
  expect(b).toBeCloseTo(0, 5)
})

test("hue wraps in degrees and invalid palette stops fail before shader compilation", () => {
  expect(oklch(0.6, 0.1, -90)).toEqual(oklch(0.6, 0.1, 270))
  expect(() => oklch(1.1, 0, 0)).toThrow(RangeError)
  expect(() => oklch(0.5, -0.1, 0)).toThrow(RangeError)
  expect(() => glslOklch(0.5, 0.1, NaN)).toThrow(RangeError)
})
