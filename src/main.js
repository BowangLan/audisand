import { renderer, lens, cameraDistance } from "./renderer.js"
import { atmosphere } from "./sound.js"
import { scenes } from "./gallery.js"

let setup = scenes[0]

const $ = (s) => document.querySelector(s)
const canvas = $("canvas"),
  play = $("#play"),
  panel = $("#panel"),
  adjust = $("#adjust")
const reduced = matchMedia("(prefers-reduced-motion: reduce)")
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi))
const home = { yaw: 0.07, pitch: 0.045, zoom: 1.105 }
const goal = {
  ...home,
  scatter: 0,
  wind: 1,
  aperture: 5.6,
  focus: cameraDistance(home.zoom, innerWidth, innerHeight) - 0.16,
}
const state = {
  ...goal,
  skyStyle: setup.skyStyle,
  time: 3,
  flow: 3,
  target: [0, 0, 0],
  brush: [0, 0, 0],
}
let objects, experiment, sand
let playing = !reduced.matches,
  speed = 1,
  scene,
  dirty = true,
  quietTimer
function notice(text) {
  $("#notice").hidden = false
  $("#notice").textContent = text
}
try {
  objects = setup.createObjects()
  scene = renderer(canvas, objects)
} catch (error) {
  notice(error.message)
  throw error
}
function resize() {
  const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2400000 / (innerWidth * innerHeight)))
  scene?.resize(
    Math.max(1, Math.round(innerWidth * ratio)),
    Math.max(1, Math.round(innerHeight * ratio)),
  )
  dirty = true
}
resize()
window.addEventListener("resize", resize)
canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault()
  scene = null
  notice("Restoring the scene…")
})
canvas.addEventListener("webglcontextrestored", () => {
  scene = renderer(canvas, sand ? experiment.objects : objects)
  resize()
  $("#notice").hidden = true
})
function showControls() {
  document.body.classList.remove("quiet")
  clearTimeout(quietTimer)
  quietTimer = setTimeout(() => {
    if (
      panel.hidden &&
      !pointers.size &&
      !document.querySelector("button:focus-visible,select:focus")
    )
      document.body.classList.add("quiet")
  }, 4600)
}
function setPlaying(next) {
  playing = next
  play.ariaPressed = String(playing)
  play.ariaLabel = playing ? "Pause" : "Play"
  play.title = play.ariaLabel + " (Space)"
}
setPlaying(playing)
play.onclick = () => setPlaying(!playing)
reduced.onchange = () => setPlaying(!reduced.matches)
const focus = $("#focus"),
  auto = $("#auto"),
  reticle = $("#reticle")
const aperture = $("#aperture"),
  stops = [22, 16, 11, 8, 6.3, 5.6, 4, 2.8, 2, 1.4]
let anchor = null,
  manual = false,
  reticleTimer
function displayFocus(d) {
  const text = d.toFixed(2) + " u"
  $('output[for="focus"]').value = text
  focus.setAttribute("aria-valuetext", d.toFixed(2) + " scene units")
  if (!manual) focus.value = (1000 * Math.log(d / 0.1)) / Math.log(600)
}
function setFocusMode(point = null, locked = false) {
  anchor = point
  manual = locked
  auto.ariaPressed = String(!anchor && !manual)
  dirty = true
}
auto.onclick = () => setFocusMode(null, auto.ariaPressed === "true")
focus.oninput = () => {
  setFocusMode(null, true)
  goal.focus = 0.1 * 600 ** (focus.valueAsNumber / 1000)
  displayFocus(goal.focus)
}
aperture.oninput = () => {
  goal.aperture = stops[aperture.valueAsNumber]
  const label = "f/" + goal.aperture
  aperture.setAttribute("aria-valuetext", label)
  $('output[for="aperture"]').value = label
}
function focusHere(e) {
  if (!scene) return
  const point = scene.focusAt(state, e.clientX / innerWidth, e.clientY / innerHeight)
  setFocusMode(point, !point)
  if (!point) {
    goal.focus = 60
    focus.value = 1000
    displayFocus(60)
  }
  reticle.style.left = e.clientX + "px"
  reticle.style.top = e.clientY + "px"
  reticle.getAnimations().forEach((animation) => animation.cancel())
  reticle.removeAttribute("hidden")
  if (!reduced.matches)
    reticle.animate(
      [
        { opacity: 1, scale: 1.25 },
        { opacity: 1, scale: 1, offset: 0.32 },
        { opacity: 0, scale: 1 },
      ],
      { duration: 730, easing: "ease-out", fill: "none" },
    )
  clearTimeout(reticleTimer)
  reticleTimer = setTimeout(() => reticle.setAttribute("hidden", ""), 710)
}
function resetCamera() {
  setFocusMode()
  goal.yaw = home.yaw + Math.round((state.yaw - home.yaw) / (2 * Math.PI)) * 2 * Math.PI
  goal.pitch = home.pitch
  goal.zoom = home.zoom
  goal.target = [0, 0, 0]
}
resetCamera()
$("#reset").onclick = resetCamera
function togglePanel(open) {
  panel.hidden = !open
  if (open) displayFocus(goal.focus)
  adjust.ariaExpanded = String(open)
  showControls()
}
adjust.onclick = () => togglePanel(panel.hidden)
const dissolve = $("#dissolve"),
  scatter = $("#scatter"),
  wind = $("#wind"),
  motion = $("#speed")
let sweep = 0
function updateSweep(direction) {
  sweep = direction
  if (sand) {
    dissolve.classList.toggle("return", sand.dropped)
    dissolve.querySelector("span").textContent = sand.dropped ? "Repack" : "Drop"
    dissolve.title = sand.dropped ? "Repack the whale (W)" : "Release the sand (W)"
    return
  }
  const reverse = sweep > 0 || (sweep === 0 && goal.scatter >= 0.999)
  dissolve.classList.toggle("return", reverse)
  dissolve.querySelector("span").textContent = reverse ? "Reform" : "Dissolve"
  dissolve.title = reverse ? "Reform the sculptures (W)" : "Dissolve in the wind (W)"
}
function setProgress(value) {
  goal.scatter = clamp(value, 0, 1)
  state.scatter = goal.scatter
  const percent = Math.round(goal.scatter * 100)
  if (scatter.valueAsNumber !== percent) scatter.value = percent
  const output = $('output[for="scatter"]')
  const label = scatter.value + "%"
  if (output.value !== label) output.value = label
  dirty = true
}
dissolve.onclick = () => {
  if (sand) {
    if (sand.dropped) {
      state.brush[2] = 0
      sand.reset()
    } else {
      sand.drop()
      setPlaying(true)
    }
    updateSweep(0)
    dirty = true
    return
  }
  const direction = dissolve.classList.contains("return") ? -1 : 1
  if (playing || !reduced.matches) {
    updateSweep(direction)
    if (!playing) setPlaying(true)
  } else {
    setProgress(direction > 0 ? 1 : 0)
    updateSweep(0)
  }
}
scatter.oninput = () => {
  setProgress(scatter.valueAsNumber / 100)
  updateSweep(0)
}
wind.oninput = () => {
  goal.wind = wind.valueAsNumber / 45
  $('output[for="wind"]').value = wind.value + "%"
}
motion.oninput = () => {
  speed = motion.valueAsNumber / 100
  $('output[for="speed"]').value = speed.toFixed(2) + "×"
}
const physicsMode = $("#physics"),
  friction = $("#friction"),
  gravity = $("#gravity")
friction.oninput = () => {
  const value = friction.valueAsNumber / 100
  if (sand) sand.physics.friction = value
  $('output[for="friction"]').value = value.toFixed(2)
}
gravity.oninput = () => {
  const value = gravity.valueAsNumber / 100
  if (sand) sand.physics.gravity[1] = -0.85 * value
  $('output[for="gravity"]').value = value.toFixed(2) + "×"
}
function setPhysics(enabled) {
  if (enabled === !!sand || physicsMode.hidden) return
  state.brush[2] = 0
  if (enabled) {
    experiment ??= setup.granularScene(objects)
    sand = experiment.sand
    sand.reset()
    gravity.oninput()
    friction.oninput()
  } else sand = null
  showObjects()
}
function showObjects() {
  scene?.setObjects(sand ? experiment.objects : objects)
  physicsMode.ariaPressed = String(!!sand)
  $("#sand-controls").hidden = !sand
  $("#dispersal").hidden = !!sand
  updateSweep(0)
  setFocusMode()
}
physicsMode.onclick = () => setPhysics(!sand)
function resetSettings() {
  setPhysics(false)
  setFocusMode()
  for (const slider of [aperture, scatter, wind, motion, friction, gravity]) {
    slider.value = slider.defaultValue
    slider.oninput()
  }
}
$("#default").onclick = resetSettings
resetSettings()
let sound
const audio = $("#audio"),
  full = $("#full")
audio.hidden = !window.AudioContext
audio.onclick = () => {
  sound ??= atmosphere()
  audio.ariaPressed = String(audio.ariaPressed !== "true")
  sound(audio.ariaPressed === "true")
}
full.hidden = !document.fullscreenEnabled
full.onclick = async () => {
  if (!document.fullscreenEnabled) return
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notice("Fullscreen is unavailable in this window.")
    setTimeout(() => ($("#notice").hidden = true), 2500)
  }
}
document.onfullscreenchange = () => (full.ariaPressed = String(!!document.fullscreenElement))

const pointers = new Map()
let tapId,
  hold,
  brushing = false,
  origin
function point(e) {
  return [e.clientX, e.clientY]
}
function positionBrush([x, y]) {
  state.brush[0] = (x - innerWidth / 2) / (innerHeight * lens)
  state.brush[1] = (0.5 - y / innerHeight) / lens
  dirty = true
}
function stopBrush() {
  clearTimeout(hold)
  brushing = false
  canvas.classList.remove("sweep")
}
const choice = $("#sceneChoice")
for (const [index, entry] of scenes.entries()) {
  choice.add(new Option(entry.name, String(index)))
}
function showSceneName() {
  choice.selectedIndex = scenes.indexOf(setup)
  $("#sceneName").textContent = setup.name
  canvas.ariaLabel =
    setup.name +
    " sculpted from drifting sand. Click or tap to focus. Use the arrow keys to orbit, plus and minus to zoom, and R to reset the view."
  physicsMode.hidden = !setup.granularScene
}
showSceneName()
function stepScene(step) {
  selectScene((scenes.indexOf(setup) + step + scenes.length) % scenes.length)
}
$("#previousScene").onclick = () => stepScene(-1)
$("#nextScene").onclick = () => stepScene(1)
choice.onchange = () => {
  selectScene(choice.selectedIndex)
  choice.blur()
}
function selectScene(index) {
  const next = scenes[index]
  if (!next || next === setup) return
  stopBrush()
  tapId = null
  state.brush[2] = 0
  togglePanel(false)
  reticle.hidden = true
  // Create geometry on demand. Release the previous simulation and its
  // contact history, including when leaving a paused physics experiment.
  objects = next.createObjects()
  setup = next
  experiment = sand = null
  state.skyStyle = next.skyStyle
  setProgress(0)
  showObjects()
  Object.assign(state, home, { target: [0, 0, 0] })
  resetCamera()
  state.focus = goal.focus = cameraDistance(home.zoom, canvas.width, canvas.height) - 0.16
  displayFocus(goal.focus)
  showSceneName()
}
function zoomBy(factor) {
  goal.zoom = clamp(goal.zoom * factor, 0.16, 2.7)
}
function orbit(x, y) {
  goal.yaw -= x
  goal.pitch = clamp(goal.pitch + y, -1.53, 1.53)
}
function pan(dx, dy) {
  const { yaw, pitch, zoom } = state
  const k = cameraDistance(zoom, innerWidth, innerHeight) / (innerHeight * lens)
  const a = Math.sin(yaw),
    b = Math.cos(yaw),
    s = Math.sin(pitch)
  const delta = [-dx * b - dy * a * s, dy * Math.cos(pitch), dx * a - dy * b * s]
  goal.target = goal.target.map((v, i) => clamp(v + delta[i] * k, -1.45, 1.45))
}
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.onpointerdown = (e) => {
  tapId = pointers.size === 0 && e.button === 0 && !e.shiftKey ? e.pointerId : null
  togglePanel(false)
  canvas.setPointerCapture(e.pointerId)
  origin = point(e)
  pointers.set(e.pointerId, origin)
  stopBrush()
  if (pointers.size === 1 && e.button === 0 && !e.shiftKey)
    hold = setTimeout(() => {
      tapId = null
      brushing = true
      canvas.classList.add("sweep")
      positionBrush(pointers.get(e.pointerId))
    }, 350)
}
canvas.onpointermove = (e) => {
  const prev = pointers.get(e.pointerId)
  if (!prev) return
  const next = point(e),
    dx = next[0] - prev[0],
    dy = next[1] - prev[1]
  pointers.set(e.pointerId, next)
  if (brushing) return positionBrush(next)
  if (Math.hypot(next[0] - origin[0], next[1] - origin[1]) > 5) {
    tapId = null
    clearTimeout(hold)
  } else if (tapId === e.pointerId) return
  if (pointers.size === 2) {
    const other = [...pointers.values()].find((p) => p !== next)
    const span = (p) => Math.max(5, Math.hypot(p[0] - other[0], p[1] - other[1]))
    zoomBy(span(prev) / span(next))
    pan(dx / 2, dy / 2)
  } else if (e.shiftKey || e.buttons === 2) pan(dx, dy)
  else orbit((dx * 4) / innerHeight, (dy * 4) / innerHeight)
}
function release(e) {
  if (e.type === "pointerup" && tapId === e.pointerId) focusHere(e)
  tapId = null
  pointers.delete(e.pointerId)
  stopBrush()
  showControls()
}
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release
canvas.onwheel = (e) => {
  e.preventDefault()
  zoomBy(
    Math.exp(clamp(e.deltaY * (e.deltaMode ? 16 : 1) * (e.ctrlKey ? 0.009 : 0.0012), -0.45, 0.45)),
  )
  showControls()
}
// Keep Space available to pause after a mouse or touch command.
// Keyboard users retain normal focus and button activation.
document.addEventListener("click", (event) => {
  if (event.detail > 0) event.target.closest("button")?.blur()
})
window.onkeydown = (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  showControls()
  if (e.key === "Escape") {
    togglePanel(false)
    return
  }
  if (
    e.target.matches("input,select") ||
    (e.target.matches("button:focus-visible") && e.key === " ")
  )
    return
  if (/^[1-9]$/.test(e.key)) return selectScene(Number(e.key) - 1)
  const actions = {
    "[": () => {
      if (!e.repeat) stepScene(-1)
    },
    "]": () => {
      if (!e.repeat) stepScene(1)
    },
    " ": () => setPlaying(!playing),
    r: resetCamera,
    a: () => setFocusMode(),
    w: () => {
      if (!e.repeat) dissolve.click()
    },
    g: () => {
      if (!e.repeat) setPhysics(!sand)
    },
    f: () => full.click(),
    arrowleft: () => orbit(-0.14, 0),
    arrowright: () => orbit(0.14, 0),
    arrowup: () => orbit(0, 0.12),
    arrowdown: () => orbit(0, -0.12),
    "=": () => zoomBy(0.85),
    "+": () => zoomBy(0.85),
    "-": () => zoomBy(1 / 0.85),
  }
  const action = actions[e.key.toLowerCase()]
  if (action) {
    e.preventDefault()
    action()
  }
}
window.onpointermove = window.onpointerdown = showControls
showControls()
let last = performance.now()
function frame(now) {
  requestAnimationFrame(frame)
  const dt = clamp((now - last) / 1000, 0, 0.08)
  last = now
  if (!scene || document.hidden) return
  if (playing) {
    state.time += dt * speed
    state.flow += dt * speed * state.wind
    if (sweep) {
      setProgress(goal.scatter + (sweep * dt * speed) / 10)
      if (goal.scatter === 0 || goal.scatter === 1) updateSweep(0)
    }
    dirty = true
  }
  function approach(a, b, rate) {
    if (a === b) return b
    dirty = true
    if (Math.abs(a - b) < 0.00005 || reduced.matches) return b
    return b + (a - b) * Math.exp(-dt * rate)
  }
  for (const key of ["yaw", "pitch", "zoom", "wind"]) {
    state[key] = approach(state[key], goal[key], 13)
  }
  state.target = state.target.map((v, i) => approach(v, goal.target[i], 14))
  if (!manual) {
    const next = clamp(scene.focusDistance(state, anchor), 0.1, 60)
    if (goal.focus !== next) displayFocus(next)
    goal.focus = next
  }
  state.focus = approach(state.focus, goal.focus, anchor || manual ? 7 : 15)
  state.aperture = approach(state.aperture, goal.aperture, 14)
  state.brush[2] = approach(state.brush[2], brushing ? 1 : 0, brushing ? 7 : 3)
  if (sand && playing) sand.advance(dt * speed, state, scene.camera(state))
  if (dirty) {
    scene.render(state)
    dirty = false
  }
}
requestAnimationFrame(frame)
