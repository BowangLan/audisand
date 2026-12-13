import { volumeShaders } from "./swarm.js"
import { surfaceGeometry, volumeGeometry } from "./particles.js"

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
function jawLine(u) {
  return 0.49 - 0.69 * Math.min(1, u / 0.285) ** 1.4
}

function torso(t, v) {
  const a = v * twoPi,
    h = cos(a),
    side = sin(a)
  // Round the leading edge and turn the flukes toward the viewer.
  const u = t < 0.07 ? (t * t * (2 - t / 0.07)) / 0.07 : t
  const r = t < 0.07 ? t : u
  const x = 1.17 - 2.37 * u
  const jaw = jawLine(u)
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

function whalePatches() {
  const patches = [
    { sample: torso, count: 250000, mapU: (u, rng) => (rng() < 0.45 ? u * 0.62 : u) },
  ]
  for (const s of [-1, 1]) {
    patches.push({ sample: flipper(s), count: 21000, flip: s > 0, weight: 1, part: 1 })
    patches.push({ sample: fluke(s), count: 15300, flip: s > 0, part: 2 })
  }
  // Sample in proportion to the dorsal fin's width.
  patches.push({ sample: dorsal, count: 8500, part: 3, mapU: (u) => 1 - (1 - u) ** (1 / 2.3) })
  return patches
}

// The coarse contact solver still needs surface normals for its outer layer.
export function whaleGeometry(random) {
  return surfaceGeometry(whalePatches(), random)
}

// Spend a small portion of the head's samples on the eyes and lower lip.
// They obey the same springs, brush and erosion as the surrounding grains.
function faceSamples(u, v, random) {
  const pick = random()
  if (pick < 0.00062) {
    const angle = twoPi * v
    const radius = 0.014 + 0.005 * (random() - 0.5)
    const side = Math.acos(-0.07 + (radius * sin(angle)) / 0.29) / twoPi
    return [0.267 + (radius * cos(angle)) / 2.37, random() < 0.5 ? side : 1 - side]
  }
  if (pick < 0.004) {
    const t = 0.045 + 0.225 * random()
    const side = Math.acos(jawLine(t) - (0.009 + 0.004 * random()) / curve(heights, t)) / twoPi
    return [t, v < 0.5 ? side : 1 - side]
  }
  // Taper sampling density toward the very narrow tip of the snout.
  return [u < 0.08 ? 0.08 * (u / 0.08) ** 0.62 : u, v]
}

export function whaleVolume(random) {
  const patches = whalePatches()
  patches[0].mapSection = faceSamples
  return volumeGeometry(patches, random)
}

// Sample a cross-section from its spine to the same skin used for rendering.
export function torsoInterior(random) {
  const [x, y, z] = torso(random(), random())
  const center = curve(spine, (1.17 - x) / 2.37)
  const r = Math.sqrt(random())
  return [x, center + (y - center) * r, z * r]
}

const whaleMotion = `
vec3 pose(vec3 p,float t){
  float phase=t*1.03+2.55*point.x;
  float tail=smoothstep(.0,1.35,-point.x);
  if(part==1.){
    float side=sign(point.z);
    vec2 shoulder=vec2(-.068,side*.215);
    p.yz=rot(side*.33*sin(t*.76))*(p.yz-shoulder)+shoulder;
  }
  p.y+=tail*.19*sin(phase)+.032*sin(t*.61);
  p.z+=tail*.103*sin(phase*.65);
  p.xy=rot(.245+.045*sin(t*.32))*p.xy;
  p.xz=rot(.18+.085*sin(t*.24))*p.xz;
  return p;
}

vec3 orient(vec3 n,float t){
  if(part==1.)n.yz=rot(sign(point.z)*.33*sin(t*.76))*n.yz;
  n.xy=rot(smoothstep(0.,1.35,-point.x)*.42*cos(t*1.03+2.55*point.x))*n.xy;
  n.xy=rot(.245+.045*sin(t*.32))*n.xy;
  n.xz=rot(.18+.085*sin(t*.24))*n.xz;
  return n;
}

vec3 destination(float r,float q){
  float fraction=section.x;
  float phase=6.283185*seed+time*(.53+.58*r);
  float rim=smoothstep(.52,.84,fraction);
  float feature=part==0.?smoothstep(.34,.82,pattern.x):0.;
  float marking=max(smoothstep(.12,1.,pattern.x+1.-pattern.y)*rim,feature);
  float freedom=(1.-.93*marking)*(1.-.82*rim);
  vec3 center=point-fraction*radial;
  float radius=fraction+freedom*sin(phase)*(.18*(1.-rim)+.033);
  radius=mix(radius,.998,max(marking,rim*.79));
  vec3 arm=radial*radius;
  if(part==0.){
    // Inner grains circulate, outer grains slide in shorter arcs.
    float roll=max(0.,1.-rim-feature)*(.28+.22*q)*time*sign(seed-.5);
    arm.yz=rot(roll+freedom*.15*sin(phase))*arm.yz;
  }else{
    // Curl around the leading edge of a flipper or fluke.
    vec3 axis=part==1.?vec3(-.79,-.47,sign(point.z)*.5):vec3(-.38,.49,sign(point.z)*.71);
    arm+=cross(normalize(axis),radial)*(.26*freedom*sin(phase));
  }
  vec3 p=center+arm;
  float wave=point.x*7.+point.z*4.+time*.94;
  float lane=p.y*53.+p.z*5.+1.35*sin(wave*.67)+time*.34;
  lane+=1.3*sin(wave*.81+point.y*14.+time*.35)+.6*cos(point.y*21.-wave);
  // Circulate the interior while the outer grains move in short arcs.
  vec3 eddy=vec3(.017*cos(lane*.7+wave),.022*sin(lane),.018*cos(lane+wave));
  eddy*=part==0.?1.:.52;
  eddy+=vec3(.013*sin(phase),.008*sin(phase*1.7),.013*cos(phase));
  p+=freedom*eddy;
  float gust=noise(vec2(point.x*3.5+time*.48,point.y*8.+point.z*4.+time*.22));
  float loose=smoothstep(.58,.96,gust+.19*r+.11*smoothstep(.3,1.4,-point.x));
  float lift=(1.-marking)*shedding*(.24+.76*rim)*pow(q,10.)*loose;
  vec3 away=radial/max(.025,length(radial));
  p+=lift*(away*.155+vec3(-.4*wind,.095*sin(wave)+.047,.09*cos(wave)));
  return pose(p,time);
}
`

// Keep the packed center dark. Grazing light picks out the silhouette
// and the raised markings, leaving the underside to reflect cool light.
const whalePigment = `
vec3 pigment(vec3 n, float key, float edge){
  float field=noise(point.xy*5.+point.z*3.+vec2(time*.13,0.));
  float vein=noise(vec2(point.x*6.,point.y*30.+point.z*16.+field*3.));
  float cool=smoothstep(.05,.48,-n.y+.19*field);
  vec3 shade=mix(uMaterial.baseColor,uMaterial.undersideColor,cool);
  vec3 hue=mix(shade,uMaterial.lightColor,smoothstep(.12,.83,key));
  // The broad reflection follows the swimming surface beneath the glints.
  vec3 V=normalize(eye-worldPoint(position));
  float shine=pow(max(dot(n,normalize(V+sun)),0.),13.);
  float glow=shine+.48*edge+.31*pattern.x;
  hue=mix(hue,uMaterial.highlightColor,clamp(glow,0.,1.));
  float light=uMaterial.ambient+uMaterial.diffuse*key*key+.38*shine
             +edge*(.83+2.65*edge)+.36*pattern.x;
  return hue*light*pattern.y*(.45+.55*vein);
}
`

export const swimmingWhale = volumeShaders(whaleMotion, whalePigment)
