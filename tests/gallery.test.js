import { expect, test } from "bun:test"
import { scenes } from "../src/gallery.js"

test("each gallery entry has a distinct name and only the whale offers contact physics", () => {
  expect(new Set(scenes.map(({ name }) => name)).size).toBe(scenes.length)
  expect(scenes.filter((s) => s.granularScene).map((s) => s.name)).toEqual(["Whale"])
})

for (const scene of scenes) {
  test(scene.name + " produces finite grain attributes and a dissolvable subject", () => {
    const objects = scene.createObjects()
    expect(objects.some((o) => o.visible && o.erodes)).toBe(true)
    for (const geometry of new Set(objects.map((o) => o.geometry))) {
      const stride = geometry.sizes.reduce((a, b) => a + b)
      expect(geometry.data.length).toBe(geometry.count * stride)
      expect(geometry.data.every(Number.isFinite)).toBe(true)
    }
    for (const object of objects) {
      const { geometry } = object
      expect(object.count).toBeLessThanOrEqual(geometry.count)
      if (object.dynamics) expect([5, 6]).toContain(geometry.sizes.length)
    }
  })
}
