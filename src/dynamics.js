// Transform feedback keeps positions and velocities on the GPU. Each object
// owns its history, even when multiple objects share the same rest geometry.
export function grainMotion(gl, program, bindGeometry, object) {
  const update = program(
    object.dynamics,
    `#version 300 es
    precision highp float;
    out vec4 color;
    void main(){color=vec4(0.);}`,
    ["nextPosition", "nextVelocity"],
  )
  const states = [0, 1].map(() => {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    bindGeometry()
    const vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, object.geometry.count * 24, gl.DYNAMIC_COPY)
    for (const slot of [6, 7]) {
      gl.enableVertexAttribArray(slot)
      gl.vertexAttribPointer(slot, 3, gl.FLOAT, false, 24, (slot - 6) * 12)
    }
    return { vao, vbo }
  })
  gl.bindBuffer(gl.ARRAY_BUFFER, null)
  let current = 0,
    lastTime

  function advance(time, use) {
    if (time === lastTime) return
    const elapsed = time - lastTime
    use(update)
    // Seed from the current pose on first draw, rewind or a time jump.
    gl.uniform1f(update.dt, elapsed > 0 && elapsed <= 0.2 ? elapsed : 0)
    const target = 1 - current
    gl.bindVertexArray(states[current].vao)
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, states[target].vbo)
    gl.enable(gl.RASTERIZER_DISCARD)
    gl.beginTransformFeedback(gl.POINTS)
    gl.drawArrays(gl.POINTS, 0, object.geometry.count)
    gl.endTransformFeedback()
    gl.disable(gl.RASTERIZER_DISCARD)
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null)
    current = target
    lastTime = time
  }

  function dispose() {
    gl.deleteProgram(update.id)
    for (const { vao, vbo } of states) {
      gl.deleteVertexArray(vao)
      gl.deleteBuffer(vbo)
    }
  }
  return {
    advance,
    dispose,
    get vao() {
      return states[current].vao
    },
  }
}
