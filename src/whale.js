// Right-handed coordinates, rostrum at +X. Sample only individual grains.
const { cos, sin, abs, pow, PI, exp } = Math
const bell = (x) => exp(-x * x)
const twoPi = PI * 2
function curve(values, u) {
  const x = Math.min(0.9999999, Math.max(0, u)) * (values.length - 1)
  const i = Math.floor(x),
    t = x - i
  const a = values[i - 1] ?? values[i],
    b = values[i],
    c = values[i + 1],
    d = values[i + 2] ?? c
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

const heights = [
  0, 0.125, 0.189, 0.242, 0.282, 0.3, 0.295, 0.279, 0.248, 0.209, 0.166, 0.124, 0.092, 0.067, 0.052,
  0.043, 0.021,
]
const widths = [
  0, 0.15, 0.212, 0.252, 0.275, 0.285, 0.281, 0.26, 0.224, 0.18, 0.131, 0.094, 0.067, 0.044, 0.033,
  0.033, 0.024,
]
const spine = [
  0.012, 0.005, -0.003, -0.007, -0.004, 0.003, 0.009, 0.01, 0.002, -0.018, -0.048, -0.091, -0.137,
  -0.165, -0.16, -0.122, -0.058,
]
function torso(t, v) {
  const a = v * twoPi,
    h = cos(a),
    side = sin(a)
  // Round the leading edge and turn the flukes toward the viewer.
  const u = t < 0.07 ? (t * t * (2 - t / 0.07)) / 0.07 : t
  const r = t < 0.07 ? t : u
  const x = 1.17 - 2.37 * u
  const jaw = 0.49 - 0.69 * Math.min(1, u / 0.285) ** 1.4
  const mouth = (h - jaw) * curve(heights, r)
  const face = 1 / (1 + exp((u - 0.276) * 170))
  const eye = Math.hypot((u - 0.267) * 2.37, (h + 0.07) * 0.29)
  const chin = (1 / (1 + exp(mouth * 180))) * face
  const lip = bell(mouth / 0.007) * face
  const ridges = Math.cos(47 * a + sin(u * 12) * 0.7)
  const throat =
    ((1 - chin * 0.05) / (1 + exp(12 * (h + 0.19 - 0.67 * face)))) * bell((u - 0.24) / 0.235)
  const knobs =
    (bell((abs(side) - 0.67) * 19) + bell(side * 19)) *
    bell((u - 0.096) * 13) *
    Math.max(0, cos(182 * u)) ** 3 *
    Math.max(0, h)
  let radius =
    1 +
    0.033 * chin -
    0.055 * lip -
    0.035 * bell(eye / 0.032) +
    0.025 * bell(eye / 0.011) +
    0.009 * ridges * throat +
    0.08 * knobs
  const y = h * curve(heights, r) * radius
  const z = side * curve(widths, r) * radius
  const twist = -0.49 * u ** 4
  const gleam =
    throat * (0.24 + 0.85 * pow(0.5 + 0.5 * ridges, 4)) +
    0.86 * bell((mouth + 0.011) / 0.005) * face +
    3.3 * bell((eye - 0.014) / 0.004) +
    1.4 * knobs
  const shade = (1 - 0.99 * lip) * (1 - 0.999 * bell(eye / 0.011))
  return [
    x,
    curve(spine, u) + y * cos(twist) - z * sin(twist),
    z * cos(twist) + y * sin(twist),
    gleam,
    shade,
  ]
}

function flipper(s) {
  return (u, v) => {
    const a = v * twoPi,
      l = sin(a),
      k = cos(a)
    const width = curve([0.078, 0.096, 0.105, 0.091, 0.087, 0.068, 0.056, 0.04, 0], u)
    const edge = width * k * (1 + 0.07 * cos(u * 65) * Math.max(0, k) ** 4)
    const x = 0.302 - 0.79 * u + 0.094 * sin(PI * u) + edge * 0.65
    const y = -0.068 - 0.47 * u - 0.071 * sin(PI * u) - 0.042 * sin(PI * 2 * u) - edge * 0.72
    const z = s * (0.201 + 0.5 * u + 0.071 * sin(u * PI) + l * width * 0.37 - edge * 0.31)
    return [x, y, z, 0.12 + 0.55 * k ** 8 + 0.35 * bell((u - 0.82) * 4), 1]
  }
}

function fluke(s) {
  return (u, v) => {
    const a = v * twoPi
    const width = curve([0.081, 0.129, 0.14, 0.129, 0.12, 0.096, 0.074, 0.046, 0], u)
    const x = -1.185 - 0.372 * u ** 1.65 + 0.077 * sin(u * PI) + width * cos(a)
    const y = sin(a) * width * 0.255,
      z = s * u * 0.577
    return [
      x,
      -0.061 + z * 0.7 + y + 0.073 * u * u,
      z * 0.715 - y * 0.7,
      0.11 + 0.52 * cos(a) ** 8,
      1,
    ]
  }
}
function dorsal(u, v) {
  const w = (1 - u) ** 1.3
  return [
    -0.365 - 0.243 * u + 0.209 * cos(twoPi * v) * w,
    0.052 + 0.118 * u + 0.027 * sin(u * PI) - 0.034 * u ** 5 + 0.061 * cos(twoPi * v) * w,
    0.041 * w * sin(v * twoPi),
    0.3 * u,
    1,
  ]
}

export function sculpt(random) {
  const dust = []
  function patch(fn, count, flip, flipperWeight = 0) {
    function sample(out, u, v) {
      const p = fn(u, v),
        b = fn(u + 0.0001, v),
        c = fn(u, v + 0.0001)
      const dx = b[0] - p[0],
        dy = b[1] - p[1],
        dz = b[2] - p[2]
      const ex = c[0] - p[0],
        ey = c[1] - p[1],
        ez = c[2] - p[2]
      const nx = dy * ez - dz * ey,
        ny = dz * ex - dx * ez,
        nz = dx * ey - dy * ex
      const length = (flip ? -1 : 1) / Math.max(1e-14, Math.hypot(nx, ny, nz))
      out.push(...p, nx * length, ny * length, nz * length, random(), flipperWeight)
    }
    for (let i = 0; i < count; i++) {
      let u = random()
      if (fn === torso && random() < 0.45) u *= 0.62
      // The dorsal fin tapers as (1-u)^1.3. Sample in proportion to
      // its width to avoid gaps at the base and a clump at the tip.
      if (fn === dorsal) u = 1 - (1 - u) ** (1 / 2.3)
      sample(dust, u, random())
    }
  }
  patch(torso, 250000, false)
  for (const s of [-1, 1]) {
    patch(flipper(s), 21000, s > 0, 1)
    patch(fluke(s), 15300, s > 0)
  }
  patch(dorsal, 8500, false)
  return new Float32Array(dust)
}
