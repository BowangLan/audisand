import { oklch, glslOklch } from "./color.js"
import { particleMaterial } from "./material.js"
import { particleObject, volumeGeometry, seededRandom, seedGeometry } from "./particles.js"
import { volumeShaders } from "./swarm.js"
import { world } from "./environment.js"

const { PI, sin, cos, sqrt } = Math
const tau = PI * 2

// The bell closes over the gills. Scallops continue into the thin trailing
// tentacles so their roots stay attached as the bell contracts.
function bell(u, v) {
  const a = tau * v
  const t = 1.76 * sqrt(u)
  const rib = cos(a * 16 + 0.5 * sin(t * 4))
  const edge = u ** 6
  const radius = 0.57 * sin(t) * (1 + (0.018 + 0.037 * edge) * rib)
  const y = 0.49 * cos(t) + 0.036 * edge * cos(16 * a)
  const veins = (0.5 + 0.5 * cos(16 * a + sin(t * 4) * 0.5)) ** 8
  return [radius * cos(a), y, radius * sin(a), veins * u + edge, 0.7 + 0.3 * rib]
}

function gills(u, v) {
  const a = tau * v
  const radius = 0.52 * sqrt(u)
  const ruffle = cos(a * 48 + 2 * sin(u * 4))
  return [
    radius * cos(a),
    -0.1 + 0.06 * u + 0.028 * ruffle,
    radius * sin(a),
    u ** 4,
    0.68 + 0.32 * ruffle,
  ]
}

function arm(i, fine) {
  const a = ((i + 0.5) * tau) / (fine ? 32 : 8)
  const length = fine ? 1.56 + 0.29 * cos(i * 7.3) : 1.38 + 0.34 * sin(i * 9)
  return (u, v) => {
    const b = a + u * (fine ? 0.8 : 2.1)
    const wave = sin(u * 9 + a * 2)
    const w = (1 - u ** 2) * (fine ? 0.005 : 0.081 + 0.027 * cos(17 * u + i))
    const fold = w * cos(tau * v)
    const r = (fine ? 0.54 : 0.185) * (1 - 0.7 * u) + 0.095 * u * wave + fold
    const curl = w * sin(tau * v) * 0.31 + fold * sin(57 * u + i) * 0.93
    return [
      r * cos(b) - curl * sin(b) + u * 0.08 * sin(11 * u + a),
      -0.038 - u * length + fold * 0.27 * cos(57 * u + i),
      r * sin(b) + curl * cos(b),
      fine ? (i % 3) / 2 : cos(tau * v) ** 8,
      1 - 0.75 * u ** 2,
    ]
  }
}

const motion = `
vec3 orient(vec3 n,float t){
  n.xy=rot(-.063*sin(t*.72))*n.xy;
  return n;
}
vec3 pose(vec3 p,float t){
  float trail=max(0.,-point.y);
  float phase=1.75*t+point.y*3.;
  float pulse=sin(phase)+.21*sin(phase*2.);
  p.xz*=1.+.092*pulse;
  p.y-=.044*pulse;
  p.x+=trail*(.116*sin(phase*.63+point.z*3.)-.086*trail*wind);
  p.z+=trail*.14*cos(phase*.83+point.x*4.);
  p=orient(p,t);
  p.y+=.09*sin(t*.7);
  return p;
}
vec3 destination(float r,float q){
  float pulse=time+seed*6.283;
  float radius=mix(section.x,.998,.78*smoothstep(.53,.86,section.x));
  vec3 p=point+(radius-section.x)*radial;
  p+=.004*vec3(cos(pulse),sin(pulse*1.5),cos(pulse*.75));
  float drift=shedding*pow(q,11.)*(.15+.85*noise(point.xy*6.+time*.34));
  p+=drift*(.24*section.yzw+vec3(.08*sin(pulse),-.44*wind,.11*cos(pulse)));
  return pose(p,time);
}
`

const palette = `
vec3 pigment(vec3 n,float key,float edge){
  float channel=.5+.5*sin(22.*point.y+3.*sin(7.*point.x+4.*point.z)-time*.67);
  float pulse=pow(.5+.5*cos(12.*point.y+2.*time),5.);
  float vein=pattern.x;
  vec3 hue=mix(uMaterial.baseColor,uMaterial.lightColor,.27*channel+.53*key);
  hue=mix(hue,uMaterial.highlightColor,.46*smoothstep(.28,1.5,vein));
  float lum=.26+.47*key+.19*edge+.38*vein+.18*pulse;
  if(part==1.){
    hue=mix(uMaterial.undersideColor,uMaterial.lightColor,vein);
    lum=.5+.48*channel;
  }
  if(part==2.){
    hue=mix(hue,uMaterial.undersideColor,smoothstep(.44,.82,channel)*(.28+.62*vein));
    lum*=.96;
  }
  if(part==3.){
    hue=vein<.2?uMaterial.lightColor:(vein<.8?uMaterial.undersideColor:uMaterial.highlightColor);
    lum=.32+.42*pulse+.38*channel;
  }
  float glow=.48*max(0.,n.y)+.35*edge;
  if(part==0.)hue+=${glslOklch(0.6, 0.205, 33)}*(glow+.63*vein*vein);
  return hue*lum*pattern.y;
}
`

const jellyShaders = volumeShaders(motion, palette)
export function jellyfish() {
  const patches = [
    { sample: bell, count: 157000, flip: true },
    { sample: gills, count: 42000, part: 1 },
  ]
  for (let i = 0; i < 8; i++)
    patches.push({ sample: arm(i, false), count: 12500, part: 2, flip: true })
  for (let i = 0; i < 32; i++)
    patches.push({ sample: arm(i, true), count: 1250, part: 3, flip: true })
  const random = seededRandom(512)
  const jelly = particleObject({
    ...jellyShaders,
    geometry: volumeGeometry(patches, random),
    position: [0.31, 0.159, 0],
    rotation: [0.19, 0, -0.97],
    shedding: 0.96,
    material: particleMaterial({
      baseColor: oklch(0.205, 0.084, 5),
      lightColor: oklch(0.625, 0.256, 24),
      undersideColor: oklch(0.625, 0.11, 202),
      highlightColor: oklch(0.755, 0.186, 56),
      sparkleColor: oklch(0.69, 0.23, 37),
      sparkleExponent: 30,
      shininess: 51,
      dustColor: oklch(0.505, 0.207, 25),
      dustLightColor: oklch(0.71, 0.13, 216),
    }),
  })
  const dust = particleObject({
    geometry: seedGeometry(56000, random),
    vertex: world,
    layer: 2,
    packed: false,
    erodes: false,
    material: particleMaterial({
      baseColor: oklch(0.225, 0.091, 357),
      lightColor: oklch(0.645, 0.118, 218),
      sparkleExponent: 17,
    }),
  })
  return [jelly, dust]
}
