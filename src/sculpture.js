// Build sculptures from sampled patches, lines and rings. The geometry stays
// in material coordinates so a moving structure can erode and reform.
import { oklch } from "./color.js"
import { seededRandom, seedGeometry, particleObject, surfaceGeometry } from "./particles.js"
import { particleMaterial } from "./material.js"
import { volumeShaders } from "./swarm.js"
import { world } from "./environment.js"

export const tau = 2 * Math.PI
export const mix = (a, b, t) => a.map((x, i) => x + t * (b[i] - x))
export function line(a, b, count, ink = 1, brightness = 1, weight = 0) {
  return { count, weight, sample: (u) => [...mix(a, b, u), ink, brightness] }
}
export function ring(
  radius,
  count,
  ink = 1,
  brightness = 1,
  weight = 0,
  center = [0, 0, 0],
  tilt = 0,
) {
  return {
    count,
    weight,
    sample(u) {
      const a = tau * u,
        y = radius * Math.sin(a)
      return [
        center[0] + radius * Math.cos(a),
        center[1] + y * Math.cos(tilt),
        center[2] + y * Math.sin(tilt),
        ink,
        brightness,
      ]
    },
  }
}
export function sphere(center, radius, count, ink = 0, brightness = 1, weight = 0) {
  return {
    count,
    weight,
    flip: true,
    sample(u, v) {
      const y = 1 - 2 * u,
        r = radius * Math.sqrt(1 - y * y)
      return [
        center[0] + r * Math.cos(tau * v),
        center[1] + radius * y,
        center[2] + r * Math.sin(tau * v),
        ink,
        brightness,
      ]
    },
  }
}
export function dust(
  count = 37000,
  baseColor = oklch(0.33, 0.082, 249),
  lightColor = oklch(0.725, 0.193, 49),
) {
  return particleObject({
    geometry: seedGeometry(count, seededRandom(423)),
    vertex: world,
    layer: 2,
    packed: false,
    erodes: false,
    material: particleMaterial({ baseColor, lightColor, sparkleExponent: 18 }),
  })
}

const stationary = `
vec3 pose(vec3 p,float t){return p;}
vec3 orient(vec3 n,float t){return n;}
`

// Every instance retains independent spring state. Weight selects a moving
// component and the two pattern attributes select pigment and intensity.
const grains = `
vec3 destination(float r,float q){
  float phase=seed*6.283185+time*.72;
  float field=noise(point.xy*5.+point.z*3.+time*.25);
  float lift=shedding*pow(q,14.)*smoothstep(.25,.92,field);
  vec3 jitter=vec3(r-.5,sin(phase),cos(phase)*.7);
  vec3 p=point+(.002+.009*pow(r,5.))*jitter;
  p+=lift*(vec3(-.57*wind,.07*sin(point.x*7.+time),0.)+.15*jitter);
  return pose(p,time);
}
`
const metal = `
vec3 pigment(vec3 n,float key,float edge){
  float glint=pow(max(0.,dot(n,normalize(sun+normalize(eye-worldPoint(point))))),9.);
  vec3 hue=mix(uMaterial.baseColor,uMaterial.lightColor,key);
  if(pattern.x==1.)hue=uMaterial.highlightColor;
  if(pattern.x==2.)hue=uMaterial.undersideColor;
  float lum=uMaterial.ambient+uMaterial.diffuse*key+.14*edge+.33*glint;
  return hue*pattern.y*(pattern.x==1.?1.:lum);
}
`

export function sculpture(
  patches,
  { motion = stationary, palette = metal, material = {}, seed = 261, ...options } = {},
) {
  return particleObject({
    geometry: surfaceGeometry(patches, seededRandom(seed)),
    ...volumeShaders(motion + grains, palette, { surface: true }),
    material: particleMaterial({ sparkleExponent: 32, shininess: 56, ...material }),
    shedding: 0.55,
    ...options,
  })
}
