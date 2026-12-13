import { oklch } from "./color.js"
import { dust, line, mix, ring, sculpture, sphere, tau } from "./sculpture.js"

// Twelve vertices, thirty edges, twenty faces. Connect adjacent face
// centers for the dual cage and fan each face out to a raised apex.
function framework() {
  const phi = (1 + Math.sqrt(5)) / 2,
    vertices = []
  for (const a of [-1, 1])
    for (const b of [-phi, phi]) {
      vertices.push([0, a, b], [a, b, 0], [b, 0, a])
    }
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 2.01
  const faces = [],
    beams = []
  for (const [i, a] of vertices.entries())
    for (let j = i + 1; j < vertices.length; j++) {
      const b = vertices[j]
      if (!near(a, b)) continue
      beams.push(line(a, b, 1030, 1, 1, 1))
      for (let k = j + 1; k < vertices.length; k++) {
        const c = vertices[k]
        if (!near(a, c) || !near(b, c)) continue
        const center = mix(mix(a, b, 0.5), c, 1 / 3)
        const apex = center.map((x) => x * 1.62)
        for (const [p, q] of [
          [a, b],
          [b, c],
          [c, a],
        ]) {
          beams.push(line(p, apex, 790, 1, 0.79, 1), line(mix(p, q, 0.5), apex, 375, 1, 0.53, 1))
        }
        const inner = center.map((x) => x * 0.72)
        for (const face of faces)
          if (face.ids.filter((id) => [i, j, k].includes(id)).length === 2)
            beams.push(line(inner, face.inner, 560, 2, 1.34, 2))
        faces.push({ ids: [i, j, k], inner })
      }
    }
  for (const p of vertices) beams.push(sphere(p, 0.039, 470, 1, 2, 1))
  return beams
}
const turn = `
vec3 pose(vec3 p,float t){
  float spin=part==1.?1.:-1.38;
  p+=.037*vec3(sin(seed*443.),cos(seed*356.),sin(seed*35.))*pow(seed,3.);
  p.xz=rot(t*.113*spin)*p.xz;
  p.yz=rot(.46+t*.068*spin)*p.yz;
  p.xy=rot(.34+t*.037)*p.xy;
  return p;
}
vec3 orient(vec3 n,float t){return pose(n,t);}
`
const gold = `
vec3 pigment(vec3 n,float key,float edge){
  float lit=.25+.75*pow(.5+.5*sin(time*1.36+point.x*2.5+point.z*3.),3.);
  vec3 hue=part==1.?uMaterial.lightColor:uMaterial.highlightColor;
  return hue*pattern.y*(.25+lit+1.8*pow(seed,5.));
}
`
export function radiant() {
  const cage = sculpture(framework(), {
    motion: turn,
    palette: gold,
    packed: false,
    scale: 0.35,
    shedding: 0.16,
    material: {
      size: 4.8,
      emission: 0.97,
      lightColor: oklch(0.71, 0.2, 46),
      highlightColor: oklch(0.87, 0.173, 89),
    },
  })
  const star = sculpture([sphere([0, 0, 0], 0.086, 17000, 1, 1.32)], {
    shedding: 0.13,
    material: { highlightColor: oklch(0.87, 0.173, 89) },
  })
  const tracery = []
  for (let i = 0; i < 10; i++) {
    const a = (i * tau) / 10
    const at = (r) => [Math.cos(a) * r, Math.sin(a) * r, -0.64]
    tracery.push(line(at(0.82), at(2.78), 1120, 1, 0.44), ring(0.045, 340, 1, 0.7, 0, at(1.21)))
  }
  for (const r of [1.05, 1.1, 1.23, 1.63]) tracery.push(ring(r, 6500, 1, 0.5, 0, [0, 0, -0.64]))
  const dial = sculpture(tracery, {
    packed: false,
    shedding: 0,
    material: { emission: 0.79, highlightColor: oklch(0.697, 0.207, 43) },
  })
  return [cage, star, dial, dust(62000, oklch(0.207, 0.079, 31), oklch(0.75, 0.184, 56))]
}

// A gallery of linked, braced tetrahedra. Alternate rows shift by half a
// cell and each node meets its counterpart on the next plane.
export function lattice() {
  const truss = []
  const node = (i, j, k) => [(i + (j % 2) * 0.5) * 0.62, (j + k * 0.37) * 0.54, k * 0.85 - 0.25]
  for (let k = -2; k <= 1; k++)
    for (let j = -3; j <= 3; j++)
      for (let i = -4; i <= 4; i++) {
        const a = node(i, j, k)
        for (const b of [
          node(i + 1, j, k),
          node(i, j + 1, k),
          node(i + Math.sign((j % 2) - ((j + 1) % 2)), j + 1, k),
        ]) {
          truss.push(line(a, b, 282, 1, 1, 1))
        }
        if (k < 1) {
          const peak = node(i, j, k + 1)
          truss.push(
            line(a, peak, 230, 1, 0.78, 1),
            line(a, node(i + 1, j, k + 1), 210, 1, 0.58, 1),
          )
        }
      }
  const sweep = `
  vec3 pose(vec3 p,float t){
    p+=.014*vec3(sin(seed*413.),cos(seed*316.),sin(seed*35.))*pow(seed,3.);
    p.z+=.17*sin(2.*p.x+2.*p.y+t*.6);
    p.xy=rot(.32+.08*sin(t*.25))*p.xy;
    p.xz=rot(.62+.19*sin(t*.25))*p.xz;
    return p;
  }
  vec3 orient(vec3 n,float t){return n;}
  `
  return [
    sculpture(truss, {
      packed: false,
      motion: sweep,
      palette: gold,
      shedding: 0.05,
      material: { lightColor: oklch(0.719, 0.196, 48), size: 2.12, emission: 1.32 },
    }),
    dust(48000),
  ]
}
