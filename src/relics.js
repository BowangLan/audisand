import { oklch } from "./color.js"
import { dust, line, ring, sculpture, sphere, tau } from "./sculpture.js"
import { duneField } from "./sun-arch.js"
import { seedGeometry } from "./particles.js"

const { sin, cos, abs } = Math

// A cutwork banner with a rising sun, stepped rays and an embroidered hem.
function silk(u, v) {
  const x = 2.69 * u - 1.2,
    y = (v - 0.5) * 1.08
  const r = Math.hypot(x + 0.68, y),
    a = Math.atan2(y, x + 0.68)
  const hem = abs(y) > 0.499 && abs(y) < 0.514
  const rays = r > 0.225 && r < 0.38 && abs(sin(a * 12)) < 0.42 * (0.39 - r) * 12 && sin(a) > -0.25
  const emblem =
    abs(r - 0.21) < 0.01 ||
    abs(r - 0.38) < 0.004 ||
    (r < 0.144 && y > -0.022) ||
    rays ||
    (abs(x + 0.68) < 0.29 && y < -0.03 && y > -0.21 && abs(sin(y * 65)) < 0.29)
  return [x, y, 0, hem || emblem ? 1 : 0, 0.82 + 0.18 * cos(v * 254)]
}
const waves = `
vec3 pose(vec3 p,float t){
  if(part==0.)return p;
  float u=(p.x+1.2)/2.69;
  float a=9.*u-t*1.56+p.y*1.7;
  p.z+=u*(.29*sin(a)+.078*cos(a*2.7-p.y*3.));
  p.y+=u*(.14*sin(a*.79)+.046*cos(p.y*11.+a)+.14);
  float fray=smoothstep(.43,1.,u)*pow(seed,.82);
  p+=fray*vec3(.64*wind,.16*sin(p.y*14.+seed*4.+t)+.19*cos(p.y*18.),.12*cos(seed*15.));
  return p;
}
vec3 orient(vec3 n,float t){
  float u=(point.x+1.2)/2.69;
  n.xz=rot(u*.86*cos(9.*u-t*1.56+point.y*1.7))*n.xz;
  return n;
}
`
export function standard() {
  return [
    sculpture(
      [
        { sample: silk, count: 363000, weight: 1 },
        line([-1.2, -1.49, 0], [-1.2, 0.76, 0], 5900, 1, 0.61),
        sphere([-1.2, 0.79, 0], 0.048, 2100, 1, 0.84),
      ],
      {
        motion: waves,
        rotation: [-0.19, 0.16, 0.094],
        shedding: 0.23,
        palette: `
  vec3 pigment(vec3 n,float key,float edge){
    if(pattern.x>0.)return uMaterial.highlightColor*pattern.y*(.43+.46*key);
    float fold=.5+.5*sin(point.x*3.36-time*1.56+point.y*1.7);
    vec3 shade=mix(uMaterial.baseColor,uMaterial.lightColor,.08+.78*fold*fold);
    return shade*pattern.y*(.41+.38*fold+.22*edge);
  }`,
        material: {
          baseColor: oklch(0.205, 0.084, 22),
          lightColor: oklch(0.628, 0.258, 27),
          highlightColor: oklch(0.825, 0.172, 79),
          dustColor: oklch(0.415, 0.17, 20),
          size: 1.22,
        },
      },
    ),
    dust(),
  ]
}

function dial(center, radius) {
  const patches = []
  for (const scale of [0.71, 0.945, 1, 1.52])
    patches.push(ring(scale * radius, 4500, 1, 0.67, 0, center))
  for (let i = 0; i < 96; i++) {
    const a = (i * tau) / 96
    const at = (r) => [center[0] + radius * r * cos(a), center[1] + radius * r * sin(a), center[2]]
    patches.push(line(at(1.01), at(i % 8 === 0 ? 2.2 : 1.065), i % 8 === 0 ? 650 : 90, 1, 0.79))
    if (i % 8 === 0) patches.push(line(at(0.94), at(-0.49), 580, 1, 0.63))
  }
  return sculpture(patches, {
    packed: false,
    shedding: 0,
    material: { highlightColor: oklch(0.768, 0.182, 61), emission: 0.79 },
  })
}
export function spire() {
  const stone = {
    count: 362000,
    flip: true,
    sample(u, v) {
      const a = tau * v
      const pleat = 0.5 + 0.5 * cos(23 * a + u * 6 + sin(a * 7 + u * 10))
      const radius =
        (0.127 + 0.47 * u ** 9 + 0.11 * u + 0.014 * sin(a * 5) + 0.024 * pleat) *
        (1 - (1 - u) ** 7) ** 0.72
      return [
        radius * cos(a) + 0.05 * sin(u * 4),
        0.785 - 1.66 * u + 0.098 * sin(a) * sin(u * 4),
        radius * sin(a),
        0,
        0.35 + 0.65 * pleat,
      ]
    },
  }
  const needle = sculpture([stone], {
    material: {
      baseColor: oklch(0.27, 0.072, 252),
      lightColor: oklch(0.85, 0.163, 83),
      size: 1.14,
    },
    shedding: 0.39,
    position: [-0.1, 0, 0],
  })
  return [needle, dial([-0.1, 0.56, -0.45], 0.47), duneField(seedGeometry(360000)), dust()]
}
