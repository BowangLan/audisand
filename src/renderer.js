import * as shaders from "./shaders.js"
import { sculpt } from "./whale.js"

export const lens = 1.57
export function cameraDistance(zoom, width, height) {
  return 3.36 * zoom * Math.max(1, (1.36 * height) / width)
}
export function renderer(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false })
  if (!gl) throw Error("WebGL 2 is unavailable. Enable hardware acceleration and reload.")
  let seed = 225
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function program(vertex, fragment) {
    const id = gl.createProgram()
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, src)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(id, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(id)
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(id))
    const uniforms = {}
    for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
      const key = gl.getActiveUniform(id, i).name
      uniforms[key] = gl.getUniformLocation(id, key)
    }
    return { id, ...uniforms }
  }
  const pass = (src) => program(shaders.screen, src)
  const sky = pass(shaders.sky),
    diffuse = pass(shaders.diffuse),
    film = pass(shaders.film),
    sampleDepth = pass(shaders.sampleDepth)
  const planet = program(shaders.orrery, shaders.grainFragment)
  const grains = program(shaders.whaleVertex, shaders.grainFragment)
  const world = program(shaders.world, shaders.grainFragment)
  function buffer(data, sizes) {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    const stride = sizes.reduce((a, b) => a + b)
    let offset = 0
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, offset * 4)
      offset += n
    })
    return { vao, count: data.length / stride }
  }
  const sand = buffer(sculpt(random), [3, 2, 3, 1, 1])
  const cloud = buffer(Float32Array.from({ length: 350000 * 4 }, random), [4])
  gl.bindVertexArray(null)
  function target(divisor) {
    return { fbo: gl.createFramebuffer(), tex: gl.createTexture(), divisor }
  }
  const scene = target(1),
    half = target(2),
    soft = target(2),
    quarter = target(6),
    haze = target(6)
  const depth = { tex: gl.createTexture() }
  let width, height
  function resize(w, h) {
    width = canvas.width = w
    height = canvas.height = h
    for (const entry of [scene, half, soft, quarter, haze]) {
      const x = (entry.w = Math.ceil(w / entry.divisor)),
        y = (entry.h = Math.ceil(h / entry.divisor))
      gl.bindTexture(gl.TEXTURE_2D, entry.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, x, y, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, entry.fbo)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, entry.tex, 0)
      if (entry === scene) {
        gl.bindTexture(gl.TEXTURE_2D, depth.tex)
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.DEPTH_COMPONENT24,
          w,
          h,
          0,
          gl.DEPTH_COMPONENT,
          gl.UNSIGNED_INT,
          null,
        )
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.tex, 0)
      }
    }
  }
  function bind(dest) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dest?.fbo ?? null)
    gl.viewport(0, 0, dest?.w ?? width, dest?.h ?? height)
  }
  function texture(location, slot, input) {
    gl.activeTexture(gl.TEXTURE0 + slot)
    gl.bindTexture(gl.TEXTURE_2D, input.tex)
    gl.uniform1i(location, slot)
  }
  function screen() {
    gl.bindVertexArray(null)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  function blur(input, dest, x, y) {
    bind(dest)
    gl.uniform1i(diffuse.firstPass, input === scene)
    texture(diffuse.source, 0, input)
    gl.uniform2f(diffuse.stepUV, x / dest.w, y / dest.h)
    screen()
  }
  function camera({ yaw, pitch, zoom, target }) {
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch)
    const matrix = [cy, 0, -sy, -sy * sp, cp, -cy * sp, sy * cp, sp, cy * cp]
    const distance = cameraDistance(zoom, width, height)
    const eye = target.map(
      (x, i) => x + distance * matrix[i + 6] - 0.084 * matrix[i] * Math.min(zoom, 1),
    )
    return { matrix, distance, eye }
  }
  function focusDistance(state, anchor) {
    const { matrix, distance, eye } = camera(state)
    if (!anchor) return distance - 0.16
    return eye.reduce((d, x, i) => d + (x - anchor[i]) * matrix[6 + i], 0)
  }
  function readFocus(x, y, size) {
    bind(half)
    gl.viewport(0, 0, size, size)
    gl.useProgram(sampleDepth.id)
    texture(sampleDepth.depths, 0, depth)
    gl.uniform2f(sampleDepth.origin, x, y)
    screen()
    const pixels = new Uint8Array(size * size * 4)
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    const samples = []
    for (let i = 0; i < pixels.length; i += 4) {
      const d = (pixels[i] * 256 + pixels[i + 1]) / 1000
      if (d > 0 && d < 59) samples.push(d)
    }
    // Prefer the median visible surface to a stray spark in front of it.
    samples.sort((a, b) => a - b)
    return samples[Math.floor(samples.length / 2)] ?? 60
  }
  function render(
    { yaw, pitch, zoom, scatter, wind, flow, time, target, brush, focus, aperture },
    pick,
  ) {
    const { matrix, distance, eye } = camera({ yaw, pitch, zoom, target })
    function use(p) {
      gl.useProgram(p.id)
      gl.uniformMatrix3fv(p.view, false, matrix)
      gl.uniform3fv(p.eye, eye)
      gl.uniform2f(p.res, width, height)
      gl.uniform1f(p.time, time)
      gl.uniform1f(p.flow, flow)
      gl.uniform1f(p.focus, focus)
      gl.uniform1f(p.aperture, aperture)
      gl.uniform1i(p.picking, !!pick)
      gl.uniform1f(p.exposure, Math.min(1, Math.max(0.28, 4.3 / (distance - 0.16))))
      gl.uniform1f(p.wind, wind)
      gl.uniform1f(p.lens, lens)
      gl.uniform1f(p.scatter, scatter)
      gl.uniform3fv(p.brush, brush)
    }
    bind(scene)
    if (pick) {
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(...pick)
      gl.colorMask(false, false, false, false)
    } else {
      use(sky)
      screen()
    }
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    // The same grains cast tiny shadows and contribute glints. Once
    // airborne, a grain stops occluding the light behind its trail.
    function subjects(cores) {
      if (scatter >= 1) return
      use(planet)
      gl.uniform1i(planet.core, cores)
      gl.bindVertexArray(cloud.vao)
      gl.drawArrays(gl.POINTS, 0, 98000)
      use(grains)
      gl.uniform1i(grains.core, cores)
      gl.bindVertexArray(sand.vao)
      gl.drawArrays(gl.POINTS, 0, sand.count)
    }
    if (!pick) {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
      subjects(true)
      gl.depthMask(false)
      gl.blendFunc(gl.ONE, gl.ONE)
    }
    subjects(false)
    use(world)
    gl.bindVertexArray(cloud.vao)
    ;[350000, 151000, 39000].forEach((count, i) => {
      gl.uniform1i(world.layer, i)
      gl.drawArrays(gl.POINTS, 0, count)
    })
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.depthMask(true)
    if (pick) {
      gl.colorMask(true, true, true, true)
      gl.disable(gl.SCISSOR_TEST)
      return readFocus(...pick)
    }
    use(diffuse)
    texture(diffuse.depths, 3, depth)
    blur(scene, half, 1, 0)
    blur(half, soft, 0, 1)
    blur(soft, quarter, 1.8, 0)
    blur(quarter, haze, 0, 1.8)
    bind(null)
    use(film)
    texture(film.source, 0, scene)
    texture(film.soft, 1, soft)
    texture(film.haze, 2, haze)
    texture(film.depths, 3, depth)
    screen()
  }
  function focusAt(state, u, v) {
    const size = Math.min(15, half.w, half.h)
    const origin = (fraction, total) =>
      Math.max(0, Math.min(total - size, Math.floor(fraction * total - size / 2)))
    const d = render(state, [origin(u, width), origin(1 - v, height), size, size])
    if (d >= 59) return null
    // Keep this world position sharp while the camera moves.
    const { eye, matrix } = camera(state)
    const x = ((u - 0.5) * width) / (height * lens),
      y = (0.5 - v) / lens
    return eye.map((p, i) => p + d * (x * matrix[i] + y * matrix[i + 3] - matrix[i + 6]))
  }
  return { resize, render, focusAt, focusDistance }
}
