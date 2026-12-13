import * as shaders from "./shaders.js"
import { grainMotion } from "./dynamics.js"
import { materialBinder } from "./material.js"
import { rotationMatrix } from "./particles.js"

export const lens = 1.57
export function cameraDistance(zoom, width, height) {
  return 3.36 * zoom * Math.max(1, (1.36 * height) / width)
}
export function renderer(canvas, objects = []) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false })
  if (!gl) throw Error("WebGL 2 is unavailable. Enable hardware acceleration and reload.")
  function program(vertex, fragment, outputs) {
    const id = gl.createProgram()
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, src)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(shader)
        gl.deleteShader(shader)
        gl.deleteProgram(id)
        throw Error(message)
      }
      gl.attachShader(id, shader)
      gl.deleteShader(shader)
    }
    if (outputs) gl.transformFeedbackVaryings(id, outputs, gl.INTERLEAVED_ATTRIBS)
    gl.linkProgram(id)
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(id)
      gl.deleteProgram(id)
      throw Error(message)
    }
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
  function buffer({ data, sizes, version, lookup }) {
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    const vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, data, version == null ? gl.STATIC_DRAW : gl.DYNAMIC_DRAW)
    bindGeometry(vbo, sizes)
    // Optional static vec4 samples shared by every vertex of this geometry.
    let table
    if (lookup) {
      table = { tex: gl.createTexture() }
      gl.bindTexture(gl.TEXTURE_2D, table.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, lookup.length / 4, 1, 0, gl.RGBA, gl.FLOAT, lookup)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    }
    return { vao, vbo, version, table }
  }
  function bindGeometry(vbo, sizes) {
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    const stride = sizes.reduce((a, b) => a + b)
    let offset = 0
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, offset * 4)
      offset += n
    })
  }
  const programs = new Map()
  const buffers = new Map()
  const motions = new Map()
  let draws = []
  function prepare(object) {
    const { vertex, fragment, geometry, dynamics } = object
    const key = vertex + "\0" + fragment
    if (!programs.has(key)) {
      const p = program(vertex, fragment)
      p.bindMaterial = materialBinder(gl, p)
      programs.set(key, p)
    }
    if (!buffers.has(geometry)) buffers.set(geometry, buffer(geometry))
    const gpu = buffers.get(geometry)
    if (dynamics && !motions.has(object)) {
      const motion = grainMotion(gl, program, () => bindGeometry(gpu.vbo, geometry.sizes), object)
      motions.set(object, { geometry, dynamics, motion })
    }
    return { object, shader: programs.get(key), gpu, motion: motions.get(object)?.motion }
  }
  // Reconcile only when membership or geometry changes. A material or
  // transform edit is read directly by the next render, with no new uploads.
  function setObjects(next) {
    const members = new Set(next)
    for (const [object, { geometry, dynamics, motion }] of motions) {
      if (members.has(object) && geometry === object.geometry && dynamics === object.dynamics)
        continue
      motion.dispose()
      motions.delete(object)
    }
    draws = next.map(prepare)
    gl.bindVertexArray(null)
    const geometries = new Set(next.map((object) => object.geometry))
    const active = new Set(draws.map((draw) => draw.shader))
    for (const [geometry, { vao, vbo, table }] of buffers) {
      if (geometries.has(geometry)) continue
      gl.deleteVertexArray(vao)
      gl.deleteBuffer(vbo)
      if (table) gl.deleteTexture(table.tex)
      buffers.delete(geometry)
    }
    for (const [key, shader] of programs) {
      if (active.has(shader)) continue
      gl.deleteProgram(shader.id)
      programs.delete(key)
    }
  }
  setObjects(objects)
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
  function camera({ yaw = 0, pitch = 0, zoom = 1, target = [0, 0, 0] }) {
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
    {
      yaw,
      pitch,
      zoom,
      scatter = 0,
      wind = 1,
      skyStyle = 0,
      flow = 0,
      time = 0,
      target,
      brush = [0, 0, 0],
      focus,
      aperture = 5.6,
    } = {},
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
      gl.uniform1f(p.focus, focus ?? distance - 0.16)
      gl.uniform1f(p.aperture, aperture)
      gl.uniform1i(p.picking, !!pick)
      gl.uniform1f(p.exposure, Math.min(1, Math.max(0.28, 4.3 / (distance - 0.16))))
      gl.uniform1f(p.wind, wind)
      gl.uniform1f(p.lens, lens)
      gl.uniform3fv(p.brush, brush)
    }
    function useObject(p, object) {
      use(p)
      gl.uniform1f(p.shedding, object.shedding)
      gl.uniform3fv(p.objectPosition, object.position)
      gl.uniformMatrix3fv(p.objectRotation, false, rotationMatrix(object.rotation))
      gl.uniform1f(p.objectScale, object.scale)
    }
    function visible(object) {
      return (
        object.visible &&
        object.material.opacity &&
        object.material.size &&
        !(object.erodes && scatter >= 1)
      )
    }
    for (const { object, gpu, motion } of draws) {
      if (!visible(object)) continue
      const { geometry } = object
      if (geometry.version !== gpu.version) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.vbo)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, geometry.data)
        gpu.version = geometry.version
      }
      motion?.advance(time, (p) => useObject(p, object))
    }
    bind(scene)
    if (pick) {
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(...pick)
      gl.colorMask(false, false, false, false)
    } else {
      use(sky)
      gl.uniform1i(sky.skyStyle, skyStyle)
      gl.uniform1f(sky.scatter, scatter)
      screen()
    }
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    // Finish every packed surface before any additive glints. Picking uses
    // the same transforms and materials, with the depth bias disabled.
    function drawParticles(core) {
      for (const { object, shader, gpu, motion } of draws) {
        const { material } = object
        if (!visible(object) || (core && !object.packed)) continue
        if (!core && !pick && !object.additive) continue
        useObject(shader, object)
        gl.uniform1i(shader.core, core)
        gl.uniform1i(shader.layer, object.layer)
        gl.uniform1f(shader.scatter, object.erodes ? scatter : 0)
        shader.bindMaterial(material)
        if (gpu.table) texture(shader.lookup, 0, gpu.table)
        gl.bindVertexArray(motion?.vao ?? gpu.vao)
        gl.drawArrays(gl.POINTS, 0, object.count)
      }
    }
    if (!pick) {
      gl.enable(gl.BLEND)
      // Reserve scene alpha for the additive light of released grains.
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ZERO)
      drawParticles(true)
      gl.depthMask(false)
      gl.blendFunc(gl.ONE, gl.ONE)
    }
    drawParticles(false)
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
  function dispose() {
    setObjects([])
    for (const p of [sky, diffuse, film, sampleDepth]) gl.deleteProgram(p.id)
    for (const entry of [scene, half, soft, quarter, haze]) {
      gl.deleteFramebuffer(entry.fbo)
      gl.deleteTexture(entry.tex)
    }
    gl.deleteTexture(depth.tex)
  }
  return { setObjects, resize, render, camera, focusAt, focusDistance, dispose }
}
