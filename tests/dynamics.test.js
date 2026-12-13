import { expect, test } from "bun:test"
import { grainMotion } from "../src/dynamics.js"

test("motion swaps buffers once per frame and reseeds after a seek", () => {
  let vao, output, dt
  const inputs = new Map(),
    frames = []
  const gl = {
    createVertexArray: () => ({}),
    createBuffer: () => ({}),
    bindVertexArray: (value) => {
      vao = value
    },
    bindBuffer: (_, buffer) => {
      if (buffer) inputs.set(vao, buffer)
    },
    bindBufferBase: (_, slot, buffer) => {
      output = buffer
    },
    bufferData() {},
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    uniform1f: (_, value) => {
      dt = value
    },
    enable() {},
    disable() {},
    beginTransformFeedback() {},
    endTransformFeedback() {},
    drawArrays: (_, first, count) => {
      expect(inputs.get(vao)).not.toBe(output)
      expect(count).toBe(8)
      frames.push({ output, dt })
    },
    deleteVertexArray: (array) => inputs.delete(array),
    deleteBuffer() {},
    deleteProgram() {},
  }
  const object = { dynamics: "update", geometry: { count: 8 }, count: 4 }
  const noop = () => {}
  const motion = grainMotion(gl, () => ({}), noop, object)
  const first = motion.vao
  for (const time of [2, 2, 2.125, 2.125, 1, 4]) {
    motion.advance(time, noop)
    expect(inputs.get(motion.vao)).toBe(frames.at(-1).output)
    expect(output).toBeNull()
  }
  expect(frames.map((frame) => frame.dt)).toEqual([0, 0.125, 0, 0])
  expect(motion.vao).toBe(first)
  motion.dispose()
  expect(inputs.size).toBe(0)
})
