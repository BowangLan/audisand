import { oklch } from "./color.js"
import { particleMaterial } from "./material.js"
import { particleObject, volumeGeometry, seededRandom, seedGeometry } from "./particles.js"
import { volumeShaders } from "./swarm.js"
import { common, project, windField } from "./shaders.js"
import { world } from "./environment.js"

const { PI, sin, cos, hypot } = Math

// Sweep a fluted section up both piers and over the opening. The bases
// flare into the same horizon as the wind ripples on the ground.
function arch(u, v) {
  const t = PI * u,
    a = 2 * PI * v
  const height = sin(t)
  const base = (1 - height) ** 3
  const x = -0.74 * cos(t) + 0.048 * sin(3 * t + 0.2)
  const y = -0.86 + 1.47 * height
  const dx = 0.74 * sin(t) + 0.144 * cos(3 * t + 0.2)
  const dy = 1.47 * cos(t)
  const angle = a + 0.53 * sin(5 * t) + 0.35 * cos(2 * t)
  const vein = 0.5 + 0.5 * cos(18 * angle + 1.1 * sin(7 * angle + t * 4))
  const rib = 0.5 + 0.5 * cos(7 * angle + 3 * t)
  const width = 0.15 + 0.075 * rib + 0.024 * vein + base * 0.28 + 0.038 * cos(5 * t - 0.5)
  const radius = (width * cos(a)) / hypot(dx, dy)
  const z = 0.16 * sin(a) * (1 + 0.42 * base + 0.19 * rib + 0.09 * vein) + 0.09 * cos(4 * t)
  return [x - radius * dy, y + radius * dx, z, vein ** 8, 0.46 + 0.43 * rib + 0.11 * vein]
}

const motion = `
vec3 pose(vec3 p,float t){return p;}
vec3 orient(vec3 n,float t){return n;}
vec3 destination(float r,float q){
  float rim=smoothstep(.5,.85,section.x);
  vec3 p=point+radial*(1.-section.x)*.82*rim;
  float gust=noise(point.xy*5.+time*.25);
  float lift=pow(q,15.)*smoothstep(.35,.85,gust)*shedding;
  float phase=seed*15.+p.y*4.+time;
  p+=.002*vec3(sin(phase),cos(phase),sin(phase*.82));
  return p+lift*(.085*section.yzw+vec3(-.64*wind,.11*sin(phase),.16*cos(phase)));
}
`
const palette = `
vec3 pigment(vec3 n,float key,float edge){
  vec3 toSun=vec3(0.,.13,0.)-point;
  float sunlit=max(0.,dot(normalize(toSun),n));
  float glow=sunlit*sunlit/(.27+dot(toSun,toSun));
  float mineral=noise(point.xy*vec2(18.,3.)+point.z*7.);
  vec3 shade=mix(uMaterial.baseColor,uMaterial.undersideColor,min(1.,.14+.79*key));
  float gold=.5*key*key+.4*glow+.08*edge;
  vec3 hue=shade+uMaterial.lightColor*gold+uMaterial.highlightColor*.24*pattern.x*(gold+.13);
  return hue*pattern.y*(.67+.54*mineral);
}
`

// An incandescent core, orbital traces and fine sand falling out of the sun.
const sunVertex = `#version 300 es
${common}
${project}
${windField}
layout(location=0) in vec4 seed;
void main(){
  float u=seed.x, v=seed.y, r=seed.z, q=seed.w;
  float a=u*6.283185;
  vec2 axis=vec2(cos(a),sin(a));
  vec3 p;
  float size=1.1, density=0.;
  vec3 shade=uMaterial.lightColor;
  if(gl_VertexID<30000){
    float z=v*2.-1.;
    vec3 n=vec3(axis*sqrt(1.-z*z),z);
    p=n*(.145+.003*r+.054*pow(q,18.));
    shade=mix(uMaterial.highlightColor,shade,pow(q,5.));
    density=1.-smoothstep(.55,1.,q);
    size+=1.05*r;
    tint=shade*(.12+.42*r);
  }else if(gl_VertexID<56000){
    float id=floor(v*6.);
    float radius=.224+id*.038;
    if(id>3.5){
      float tick=floor(u*144.);
      float angle=6.283185*tick/144.;
      axis=vec2(cos(angle),sin(angle));
      radius+=r*(mod(tick,12.)<.5?.045:.011);
    }
    p=vec3(rot(time*.047)*axis*(radius+.002*q),0.);
    if(id==2.||id==3.){
      p.yz=rot(1.17+id*.06)*p.yz;
      p.xy=rot(-.55+time*.081)*p.xy;
    }
    tint=shade*(.025+.12*q);
  }else{
    float fall=fract(v+time*(.16+.075*q));
    float radius=(.03+.053*fall)*r*r;
    p=vec3(radius*axis.x-.058*wind*fall*fall,-.99*fall,radius*axis.y);
    p.x+=.024*sin(fall*9.+time)*fall;
    size+=.61*q;
    tint=shade*(.09+.56*pow(q,5.))*(1.-.71*fall);
  }
  vec3 pos=worldPoint(p);
  if(brush.z>0.){
    vec3 cameraPoint=camera(pos);
    vec2 delta=cameraPoint.xy+brush.xy*cameraPoint.z;
    float push=brush.z*(1.-smoothstep(0.,.24+.17*q,length(delta)));
    pos+=view*vec3(rot(push)*delta*(.7+r),.19*v)*push;
    density*=1.-smoothstep(0.,.24,push);
  }
  vec3 surface=pos;
  float start=.49+.19*q+.12*fracture(p);
  float age=erode(pos,p,normalize(p),start,seed.xyz);
  tint*=1.-smoothstep(.04,.22,age);
  particle(surface,pos,shade*.4,density,start,size,1.);
}`

const dunes = `#version 300 es
${common}
${project}
layout(location=0) in vec4 seed;
void main(){
  float x=9.*(seed.x-.5);
  float z=7.*(seed.y-.5);
  float r=seed.z,q=seed.w;
  float ridge=z*4.3+.63*sin(x*3.42+z*2.+flow*.25);
  float dune=.5+.5*cos(2.*ridge+sin(ridge*.64-x*2.));
  float y=-.826+.135*dune+.021*sin(13.*ridge+x*6.)+.024*r;
  vec3 p=vec3(x,y,z);
  float sunPath=exp(-7.*abs(x+.14*sin(3.*ridge)))*smoothstep(-1.2,.3,z);
  float light=.1+pow(dune,4.)*(.34+q*q)+.84*sunPath;
  tint=mix(uMaterial.baseColor,uMaterial.lightColor,sunPath);
  tint*=light*(.22+1.3*r*r+3.*pow(q,21.))*(1.-smoothstep(1.9,4.1,length(p.xz)));
  grain(camera(p),1.47+1.1*q,1.);
}`

const basalt = volumeShaders(motion, palette)
export function sunArch() {
  const random = seededRandom(921)
  const stone = particleObject({
    ...basalt,
    geometry: volumeGeometry([{ sample: arch, count: 401000, flip: true }], random),
    shedding: 1,
    material: particleMaterial({
      baseColor: oklch(0.135, 0.046, 270),
      undersideColor: oklch(0.4, 0.085, 237),
      lightColor: oklch(0.739, 0.189, 52),
      dustColor: oklch(0.32, 0.073, 253),
      dustLightColor: oklch(0.765, 0.178, 61),
      sparkleExponent: 38,
      shininess: 75,
      reflectivity: 0.52,
      sparkle: 0.64,
      size: 1.13,
    }),
  })
  const geometry = seedGeometry(340000, random)
  const sun = particleObject({
    geometry,
    vertex: sunVertex,
    count: 68000,
    position: [0, 0.13, 0],
    material: particleMaterial({
      lightColor: oklch(0.705, 0.206, 45),
      highlightColor: oklch(0.88, 0.174, 92),
    }),
  })
  const dust = particleObject({
    geometry,
    vertex: world,
    count: 32000,
    layer: 2,
    packed: false,
    erodes: false,
    material: particleMaterial({
      baseColor: oklch(0.395, 0.075, 217),
      lightColor: oklch(0.67, 0.182, 52),
      sparkleExponent: 18,
    }),
  })
  return [stone, sun, duneField(geometry), dust]
}

export function duneField(geometry) {
  return particleObject({
    geometry,
    vertex: dunes,
    packed: false,
    erodes: false,
    material: particleMaterial({
      baseColor: oklch(0.34, 0.083, 245),
      lightColor: oklch(0.76, 0.183, 59),
    }),
  })
}
