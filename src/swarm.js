import { materialGLSL } from "./material.js"
import { common, project, windField } from "./shaders.js"

// Surface patches already store the normal at location 2. Volume samples
// additionally store a radius vector and a fraction for internal movement.
function inputs(surface) {
  return `
layout(location=0) in vec3 point;
layout(location=1) in vec2 pattern;
layout(location=2) in vec3 radial;
layout(location=3) in float seed;
layout(location=4) in float part;
${surface ? "#define section vec4(1., radial)" : "layout(location=5) in vec4 section;"}
layout(location=6) in vec3 position;
layout(location=7) in vec3 velocity;
uniform float shedding;

vec3 brushOffset(vec3 p){
  if(brush.z<=0.)return vec3(0.);
  vec3 eyeSpace=camera(worldPoint(p));
  vec2 delta=eyeSpace.xy+brush.xy*eyeSpace.z;
  float d=length(delta);
  if(d>.52)return vec3(0.);
  // Different reaches and release directions break up the rim of a stroke.
  float reach=.22+.30*hash(vec2(seed,57.));
  float push=brush.z*(1.-smoothstep(.0,reach,d));
  float curl=sin(time*1.5+point.y*16.+point.z*9.+seed*3.);
  vec2 swirl=rot(push*(.8+curl))*delta*(1.+1.22*seed);
  vec2 kick=vec2(-wind*.11,.085*curl)+.055*vec2(cos(seed*93.),sin(seed*93.));
  vec3 impulse=vec3(swirl+kick,.27*seed-.061)*push;
  return (view*impulse)*objectRotation/objectScale;
}
`
}

function dynamics(motion, attributes) {
  return `#version 300 es
${common}
${project}
${attributes}
${motion}
uniform float dt;
out vec3 nextPosition;
out vec3 nextVelocity;

void main(){
  float r=hash(vec2(seed,31.)), q=hash(vec2(seed,72.));
  vec3 target=destination(r,q);
  // Exact critically damped spring solution for a constant target over dt.
  // Response varies independently of grain brightness and size.
  float rate=mix(mix(5.5,24.,r),19.,smoothstep(.68,.95,section.x));
  if(dt==0.){
    nextPosition=target;
    nextVelocity=vec3(0.);
  }else{
    target+=.85*brushOffset(position);
    vec3 offset=position-target;
    vec3 change=velocity+rate*offset;
    float decay=exp(-rate*dt);
    nextPosition=target+(offset+dt*change)*decay;
    nextVelocity=(velocity-rate*dt*change)*decay;
  }
  gl_Position=vec4(0.);
}`
}

function volumeVertex(motion, palette, attributes) {
  return `#version 300 es
${common}
${project}
${windField}
${attributes}
${motion}
${palette}
out vec2 facet;

void main(){
  float q=hash(vec2(seed,36.)), r=hash(vec2(seed,92.));
  float start=1.;
  if(scatter>0.){
    float edge=(objectRotation*point).x*clamp(wind*4.,-1.,1.);
    start=clamp(.395+.242*edge+.38*fracture(point)+.081*(q-.5)-.075*pow(r,7.),.008,.77);
  }
  float age=max(0.,scatter-start);
  float opacity=1.-smoothstep(.092,.23,age);
  if(age>=.23 || (core && age>.018)){
    gl_Position=vec4(2.,2.,2.,1.);
    gl_PointSize=1.;
    return;
  }

  vec3 local=position+.48*brushOffset(position);
  float t=time-age*10.;
  vec3 rest=pose(point,time);
  vec3 displacement=local-rest;
  if(age>0.)local=pose(point,t)+displacement;
  vec3 pos=worldPoint(local);
  vec3 axis=orient(section.yzw,t);
  vec3 n=objectRotation*axis;
  float separation=dot(displacement,axis)-(1.-section.x)*length(radial);
  float loose=max(smoothstep(.008,.047,separation),smoothstep(0.,.018,age));
  erode(pos,point,n,start,vec3(q,r,seed));
  vec3 viewPoint=camera(pos);
  float size=(.74+.56*r*uMaterial.sizeVariation)*objectScale;
  // Project a physical grain diameter. Packed grains overlap and block light
  // from behind. Once free, they fan out as finer, individually lit grains.
  float diameter=.0084*size*uMaterial.size*res.y*lens/max(.03,-viewPoint.z);
  facet=vec2(seed,r);
  if(picking){
    project(viewPoint);
    gl_PointSize=clamp(diameter*(1.-.54*loose),1.5,24.);
    tint=vec3(opacity);
    blur=0.;
    return;
  }
  vec3 V=normalize(eye-pos);
  float key=smoothstep(-.54,.9,dot(n,sun));
  float edge=pow(1.-abs(clamp(dot(n,V),-1.,1.)),3.)*uMaterial.rim;
  vec3 base=pigment(n,key,edge);
  // Grains under the outer strata receive diffuse light. As a stroke or a
  // gust pulls them out, they catch the same light as the exposed grains.
  float access=max(loose,smoothstep(.54,.88,section.x));
  base*=.43+.57*access;
  float variation=mix(1.,.75+.50*seed,uMaterial.grainVariation);
  if(core){
    project(viewPoint);
    gl_Position.z+=.06*(1.-viewPoint.z/(viewPoint.z-shadowBias));
    gl_PointSize=clamp(diameter,1.28,32.)*(1.-loose);
    if(loose>=.98)gl_Position=vec4(2.,2.,2.,1.);
    tint=base*variation*uMaterial.color;
    blur=uMaterial.opacity*(1.-loose);
    return;
  }

  float a=6.283185*q+time*(.18+.45*r);
  float y=2.*seed-1.;
  vec3 facetNormal=normalize(vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y))+.23*velocity);
  float shine=pow(max(0.,dot(facetNormal,normalize(V+sun))),uMaterial.shininess);
  float spark=pow(hash(vec2(seed,51.)),uMaterial.sparkleExponent)
              *(.23+pow(max(0.,sin(seed*257.+time*uMaterial.sparkleSpeed*2.5)),12.));
  float light=(.75+.81*key+.27*edge)*(.22+.78*access);
  tint=base*.21+light*(uMaterial.highlightColor*shine*uMaterial.reflectivity+
      uMaterial.sparkleColor*uMaterial.sparkle*spark);
  vec3 ash=mix(uMaterial.dustColor,uMaterial.dustLightColor,r);
  tint+=loose*mix(base,ash,.48)*(.34+.52*seed);
  float subpixel=mix(.45,1.,smoothstep(280.,650.,res.y));
  grain(viewPoint,size*(1.62+1.12*spark+1.05*shine),opacity*subpixel);
  // Only glints close to the foremost layer can escape through packed grains.
  float bias=(shadowBias-.009*objectScale)*(1.-loose);
  gl_Position.z+=.06*(1.-viewPoint.z/(viewPoint.z-bias));
  looseLight=loose*min(1.,dot(tint,vec3(1.5)));
}`
}

const volumeFragment = `#version 300 es
${common}
${materialGLSL}
in vec3 tint;
in float blur;
in float looseLight;
in vec2 facet;
uniform bool core;
out vec4 color;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float a=facet.x*6.283185;
  p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
  p.y*=mix(mix(1.02,1.25,facet.y),1.,core?0.:blur);
  float d=dot(p,p);
  if(d>1. || (picking && tint.r<.08))discard;
  if(core){
    // Stable microfacets give a magnified grain a rough, broken edge.
    float grit=hash(floor(p*4.)+facet.x*97.);
    if(d>.74+.26*grit)discard;
    float face=(1.04-.26*d+.12*p.x)*(.7+.6*grit);
    color=vec4(tint*face,blur*(1.-smoothstep(.68,1.,d)));
    return;
  }
  float falloff=mix(exp(-uMaterial.falloff*d),.58*(1.-smoothstep(.65,1.,d)),blur);
  color=vec4(tint*falloff,looseLight*falloff);
}`

export function volumeShaders(motion, palette, { surface = false } = {}) {
  const attributes = inputs(surface)
  return {
    dynamics: dynamics(motion, attributes),
    vertex: volumeVertex(motion, palette, attributes),
    fragment: volumeFragment,
  }
}
