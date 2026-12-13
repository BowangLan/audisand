import { common, project, windField } from "./shaders.js"
import { particleObject, seedGeometry, seededRandom } from "./particles.js"
import { particleMaterial } from "./material.js"
import { dust, sculpture, sphere } from "./sculpture.js"

const spiral = `#version 300 es
${common}
${project}
${windField}
layout(location=0) in vec4 seed;
void main(){
  float r=.17+2.84*pow(seed.x,1.35);
  float band=floor(seed.y*7.);
  float fuzz=(fract(seed.y*7.)-.5)*(.58+.97*seed.w);
  float a=band*.8976+3.12*log(r)+fuzz+time*.091/(r+.47);
  float w=sin(8.*r+band+time*.18);
  a+=.17*w+.1*sin(r*16.+fuzz*5.);
  vec3 p=vec3(cos(a)*r,sin(a)*r,(seed.z-.5)*(.15+.32*r)*seed.w+.071*w);
  p.yz=rot(-.61)*p.yz;
  p.xy=rot(.27)*p.xy;
  vec3 pos=worldPoint(p);
  if(brush.z>0.){
    vec3 d=camera(pos);
    vec2 delta=d.xy+brush.xy*d.z;
    float strength=brush.z*(1.-smoothstep(.0,.46,length(delta)));
    pos+=view*vec3(rot(strength)*delta*(2.1+seed.z),.26*seed.w)*strength;
  }
  float start=.47+.13*p.x*sign(wind)+.18*fracture(p)+.09*(seed.z-.5);
  float age=erode(pos,p,normalize(p),clamp(start,.01,.77),seed.yzw);
  float ash=noise(p.xy*4.+seed.w*.51+time*.049);
  vec3 hue=mix(uMaterial.baseColor,uMaterial.lightColor,exp(-2.24*(r-.17)));
  if(band==3.||band==6.)hue=mix(hue,uMaterial.undersideColor,smoothstep(.38,.91,r)*ash);
  float star=pow(seed.w,13.)*uMaterial.sparkle;
  float glow=.32+.56*exp(-12.*(r-.17))+1.06*star;
  tint=hue*glow*(.12+.91*ash)*(.31+seed.z)*(1.-smoothstep(1.53,2.93,r));
  tint*=1.-smoothstep(.065,.23,age);
  grain(camera(pos),1.38+1.26*seed.z+star*2.18,1.13);
  looseLight=min(1.,dot(tint,vec3(1.5)));
}`

export function galaxy() {
  const voidCore = sculpture([sphere([0, 0, 0], 0.177, 46000)], {
    shedding: 0,
    material: { color: [0.004, 0.004, 0.008], sparkle: 0, reflectivity: 0, size: 1.22 },
  })
  const disk = particleObject({
    geometry: seedGeometry(564000, seededRandom(527)),
    vertex: spiral,
    packed: false,
    material: particleMaterial({
      baseColor: [0.82, 0.006, 0.048],
      lightColor: [1, 0.62, 0.16],
      undersideColor: [0.015, 0.33, 0.35],
    }),
  })
  return [voidCore, disk, dust(61000, [0.13, 0.024, 0.079], [0.97, 0.28, 0.123])]
}
