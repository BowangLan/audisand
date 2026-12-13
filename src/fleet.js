import { oklch } from "./color.js"
import { dust, ring, sculpture, sphere, tau } from "./sculpture.js"
import { orrery } from "./environment.js"
import { particleObject, seedGeometry } from "./particles.js"
import { particleMaterial } from "./material.js"

const { sin, cos, abs } = Math
const bevel = (x) => Math.sign(x) * abs(x) ** 0.46

function hull(u, v) {
  const a = tau * v
  const radius = (1 - u ** 2.3) * (0.88 + 0.21 * sin(u * 4.8))
  const y = 0.115 * bevel(cos(a)) * radius
  const z = 0.186 * bevel(sin(a)) * radius
  const gold = (abs(y) < 0.005 && u > 0.16 && u < 0.89) || abs(u - 0.12) < 0.005
  const plate = 0.78 + 0.22 * cos(14 * a) - 0.27 * cos(49 * u) ** 30
  return [-0.84 + 1.92 * u, y + 0.057 * u, z, gold ? 1 : 0, gold ? 1.4 : plate]
}

// Raised solar vanes taper to sweeping points, with recessed channels
// between the spars and thin bands of gold tracing the leading edges.
function sail(side, cruiser) {
  return (u, v) => {
    const a = tau * v
    const w = (cruiser ? 0.67 : 0.33) * (1 - u ** 1.48) + 0.018
    const span = (cruiser ? 1.04 : 0.73) * u
    const chord = bevel(cos(a))
    const x = (cruiser ? 0.09 - 0.98 * u : 0.45 + 0.16 * sin(4 * u) - 0.19 * u * u) + w * chord
    const thickness = (0.043 + 0.072 * (1 - u)) * bevel(sin(a)) * (1 - u * 0.85)
    const stripe = abs(chord - 0.84) < 0.019 || abs(u - 0.84) < 0.009 || abs(u - 0.865) < 0.004
    const panel = 0.54 + 0.45 * u + 0.34 * chord + 0.16 * cos(36 * u) ** 8
    const y = cruiser ? 0.1 * u + 0.095 * sin(u * 3.2) + thickness : side * (span + 0.026)
    const z = cruiser ? side * (0.095 + span) : thickness + 0.064 * sin(u * 4)
    return [x, y, z, stripe ? 1 : chord < -0.67 ? 2 : 0, stripe ? 1.31 : panel]
  }
}
function drive(x, radius, count) {
  const patch = ring(radius, count, 1, 1.48)
  return {
    count,
    sample(u, v) {
      const [y, z] = patch.sample(u, v)
      return [x, y, z, 1, 0.35 + cos(u * 23 * tau) ** 8]
    },
  }
}
function hullParts(cruiser) {
  const parts = [
    { sample: hull, count: 95000, flip: true },
    sphere([0.03, 0.113, 0], 0.086, 6500, 2),
    drive(-0.837, 0.109, 2300),
  ]
  for (const side of [-1, 1]) {
    parts.push({ sample: sail(side, cruiser), count: 71000, flip: cruiser ? side < 0 : side > 0 })
    // Twin wakes trail behind the drive. Their transverse motion increases
    // with distance to keep the emission points joined to the hull.
    parts.push({
      weight: 1,
      count: 27500,
      sample(u, v) {
        const a = tau * v,
          radius = (0.037 + 0.11 * u) * (0.16 + 0.84 * sin(19 * a) ** 4)
        return [
          -0.78 - u * 2,
          0.015 + radius * cos(a),
          0.096 * side + radius * sin(a),
          u < 0.081 ? 1 : 0,
          (1 - u) ** 2,
        ]
      },
    })
  }
  if (cruiser) {
    parts.push(drive(-0.48, 0.63, 8900), drive(-0.52, 0.596, 8700), drive(-0.54, 0.66, 8200))
    for (let i = 0; i < 16; i++) {
      const a = (tau * i) / 16
      parts.push({
        count: 1500,
        sample(u, v) {
          const r = 0.15 + 0.47 * u,
            t = a + 0.16 * u + 0.028 * bevel(cos(v * tau))
          return [-0.4 - 0.11 * u + 0.014 * sin(v * tau), r * cos(t), r * sin(t), 2, 1]
        },
      })
    }
  } else {
    for (const side of [-1, 1]) parts.push(sphere([0.55, 0.15 * side, 0.09], 0.11, 6900, 1, 0.82))
  }
  return parts
}
const flight = `
vec3 pose(vec3 p,float t){
  if(part==1.){
    float trail=max(0.,-.78-p.x);
    float wav=sin(trail*6.+2.*t+14.*p.z);
    p.y+=trail*(.16*wav-.059*wind);
    p.z+=trail*.13*cos(trail*3.+t);
    p.x-=.09*trail*sin(seed*24.+t*3.);
  }
  p.yz=rot(.16*sin(t*.63+objectPosition.x))*p.yz;
  p.y+=.072*sin(.9*t+objectPosition.y*3.);
  return p;
}
vec3 orient(vec3 n,float t){
  n.yz=rot(.16*sin(t*.63+objectPosition.x))*n.yz;
  return n;
}
`
const lacquer = `
vec3 pigment(vec3 n,float key,float edge){
  vec3 body=mix(uMaterial.baseColor,uMaterial.lightColor,.2+.74*key);
  if(pattern.x==2.)body=uMaterial.undersideColor;
  if(part==1.)return mix(body,uMaterial.highlightColor,.74*pattern.x)*pattern.y;
  if(pattern.x==1.)return uMaterial.highlightColor*pattern.y;
  return body*pattern.y*(.23+.77*key+.31*edge);
}
`
function ship(cruiser, density = 1) {
  const patches = hullParts(cruiser)
  for (const p of patches) p.count = Math.ceil(p.count * density)
  return sculpture(patches, {
    motion: flight,
    palette: lacquer,
    shedding: 0.31,
    position: cruiser ? [0.1, 0.026, 0] : [0.36, 0.018, 0.06],
    scale: cruiser ? 0.86 : 1,
    rotation: cruiser ? [0.58, 0.69, 0.18] : [0.24, 0.35, 0.29],
    material: {
      baseColor: oklch(0.19, 0.078, 12),
      lightColor: oklch(0.611, 0.25, 27),
      undersideColor: oklch(0.26, 0.066, 256),
      highlightColor: oklch(0.766, 0.18, 61),
      dustColor: oklch(0.505, 0.208, 23),
      sparkleColor: oklch(0.74, 0.194, 53),
      size: density < 1 ? 2.05 : 1.27,
    },
  })
}
export function fleet() {
  const lead = ship(false)
  const escort = ship(false, 0.24)
  const escorts = [
    [-1.13, 0.19, -0.68],
    [-0.51, 0.71, -1.48],
    [-0.28, -0.89, -0.78],
  ].map((position, i) => ({
    ...escort,
    position,
    scale: [0.48, 0.32, 0.37][i],
  }))
  return [lead, ...escorts, dust(41000)]
}
export function jumpship() {
  const planet = particleObject({
    geometry: seedGeometry(127000),
    vertex: orrery,
    scale: 1.9,
    position: [-2.2, 1.1, -2.6],
    material: particleMaterial({
      baseColor: oklch(0.25, 0.107, 265),
      lightColor: oklch(0.81, 0.15, 214),
    }),
  })
  return [ship(true), planet, dust()]
}
