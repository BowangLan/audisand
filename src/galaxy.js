import { oklch } from "./color.js"
import {
  horizon,
  isco,
  jetBase,
  jetTime,
  jetTrajectory,
  spin,
  trajectory,
  travelTime,
} from "./accretion.js"
import { common, project, windField } from "./shaders.js"
import { particleObject, seedGeometry, seededRandom, surfaceGeometry } from "./particles.js"
import { particleMaterial } from "./material.js"
import { dust, sphere } from "./sculpture.js"

const gravitationalRadius = 0.12
const plasma = `#version 300 es
${common}
${project}
${windField}
layout(location=0) in vec4 seed;
uniform highp sampler2D lookup;
const float tau=6.2831853;
const float rg=${gravitationalRadius};
const float horizon=${horizon};
const float isco=${isco};
const float clockRate=8.;

// Manual filtering works without floating-point texture extensions.
vec4 samplePath(int i,float fraction){
  return mix(texelFetch(lookup,ivec2(i,0),0),texelFetch(lookup,ivec2(i+1,0),0),fraction);
}

float doppler(vec3 velocity,vec3 pos){
  vec3 sight=normalize(eye-worldPoint(pos));
  return sqrt(max(0.,1.-dot(velocity,velocity)))/
         max(.001,1.-dot(objectRotation*velocity,sight));
}

float diskFade(float r){
  return 1.-smoothstep(18.,32.,r);
}

float releaseAt(vec3 local,float jitter){
  return clamp(.47+.13*local.x*sign(wind)+.18*fracture(local)+jitter,.01,.77);
}

float brushStrength(vec2 delta){
  return brush.z*(1.-smoothstep(.0,.46,length(delta)));
}

// Brush and wind are gallery effects applied after evaluating the flow.
vec3 plasmaPosition(vec3 p){
  vec3 pos=worldPoint(p);
  if(brush.z>0.){
    vec3 d=camera(pos);
    vec2 delta=d.xy+brush.xy*d.z;
    float strength=brushStrength(delta);
    pos+=view*vec3(rot(strength)*delta*(2.1+seed.z),.26*seed.w)*strength;
  }
  if(scatter>0.){
    vec3 local=objectRotation*p;
    float start=releaseAt(local,.09*(seed.z-.5));
    float erosion=erode(pos,local,normalize(local),start,seed.yzw);
    tint*=1.-smoothstep(.065,.23,erosion);
  }
  return pos;
}

void drawPlasma(vec3 pos,float size){
  grain(camera(pos),size,1.13);
  looseLight=min(1.,dot(tint,vec3(1.5)));
}
`

const diskVertex = `${plasma}
const float duration=${travelTime.toFixed(1)};
const float a=${spin};
const float patchLifetime=96.;

// Samples are at quadratic intervals in time remaining until capture.
vec4 orbit(float remaining){
  int last=textureSize(lookup,0).x-1;
  float t=min(1.,remaining/duration)*float(last*last);
  int i=min(int(sqrt(t)),last-1);
  return samplePath(i,(t-float(i*i))/float(2*i+1));
}

// Carry hot patches with the grains. Overlapping generations let the
// faster inner orbits stretch each patch out over its lifetime.
float emission(float remaining,float offset,float age,float epoch){
  vec2 path=orbit(remaining+age).xy;
  float angle=offset+path.y;
  vec2 p=path.x*vec2(cos(angle),sin(angle));
  return .64*noise(p*.56+epoch)+.36*noise(p*2.3-epoch);
}

void main(){
  // Uniform travel times give a steady flux. Recycle only after capture.
  float t=time*clockRate;
  float remaining=duration*(1.-fract(seed.x+t/duration));
  vec4 path=orbit(remaining);
  float r=path.x;
  float offset=tau*seed.y;
  float angle=offset+path.y;
  vec3 radial=vec3(cos(angle),sin(angle),0.);
  vec3 tangent=vec3(-radial.y,radial.x,0.);
  // Give the equatorial solution a thin, flared emitting layer.
  float height=.21*(seed.w-.5)*smoothstep(horizon,isco,r);
  vec3 p=(radial+vec3(0.,0.,height))*(r*rg);

  // Approximate redshift with the equatorial lapse and a straight sightline.
  float lapse=sqrt(max(0.,(r-horizon)*(r-2.+horizon)/(r*r+a*a+2.*a*a/r)));
  float shift=lapse*doppler(path.z*radial+path.w*tangent,p);
  float epoch=floor(t/patchLifetime);
  float age=mod(t,patchLifetime);
  float patches=mix(emission(remaining,offset,age+patchLifetime,epoch-1.),
                    emission(remaining,offset,age,epoch),smoothstep(0.,patchLifetime,age));
  float heat=pow(min(1.,isco/r),.75);
  vec3 hue=mix(uMaterial.baseColor,uMaterial.lightColor,pow(heat,2.1));
  float star=pow(hash(seed.zw),14.)*uMaterial.sparkle;
  // Compensate for additive overdraw edge-on and the sparse inner plunge.
  float incidence=abs(dot(objectRotation[2],normalize(eye-objectPosition)));
  float glow=(.61+1.5*star)*(.28+5.*patches*patches*patches)*heat;
  glow*=mix(.22,1.,smoothstep(.0,.69,incidence));
  glow*=1.+2.*(1.-smoothstep(horizon,isco,r));
  tint=hue*glow*pow(shift,1.55)*diskFade(r);
  drawPlasma(plasmaPosition(p),1.38+1.26*seed.z+star*2.18);
}`

const jetVertex = `${plasma}
const float duration=${jetTime.toFixed(1)};
const float base=${jetBase};

// The additive disk doesn't write depth. Attenuate only jet light whose
// sightline crosses the disk between the viewer and the displaced grain.
float diskTransmission(vec3 pos){
  vec3 normal=objectRotation[2];
  float from=dot(eye-objectPosition,normal);
  float to=dot(pos-objectPosition,normal);
  if(from*to>=0.)return 1.;
  vec3 hit=mix(eye,pos,from/(from-to));
  vec3 local=(hit-objectPosition)/objectScale;
  float r=length(local)/rg;
  float coverage=smoothstep(horizon,isco,r)*diskFade(r);
  if(scatter>0.){
    float start=releaseAt(local,0.);
    coverage*=1.-smoothstep(start-.045,start+.045,scatter);
  }
  if(brush.z>0.){
    vec3 d=camera(hit);
    coverage*=1.-brushStrength(d.xy+brush.xy*d.z);
  }
  // An oblique ray passes through a longer column of gas. Limit that
  // correction at grazing angles because the disk has finite thickness.
  float incidence=abs(dot(normal,normalize(eye-pos)));
  float opticalDepth=4.*coverage*pow(isco/max(isco,r),1.5)/max(.2,incidence);
  return exp(-opticalDepth);
}
void main(){
  float t=time*clockRate;
  float age=fract(seed.x+t/duration);
  int last=textureSize(lookup,0).x-1;
  float x=age*float(last);
  int i=min(int(x),last-1);
  vec4 path=samplePath(i,x-float(i));
  float pole=seed.z<.5?-1.:1.;
  float z=path.x;
  float angle=tau*seed.y+path.y;
  vec3 radial=vec3(cos(angle),sin(angle),0.);
  vec3 tangent=vec3(-radial.y,radial.x,0.);
  // Each streamline has radius proportional to sqrt(z). Its radial speed
  // is therefore radius * dz/dt / (2*z).
  float radius=(.25+.55*seed.w*seed.w)*sqrt(seed.w*z/base);
  vec3 p=rg*(radius*radial+vec3(0.,0.,pole*z));
  vec3 velocity=vec3(0.,0.,pole*path.z)+radius*(.5*path.z/z*radial+path.w*tangent);
  float shift=doppler(velocity,p);
  float incidence=abs(dot(objectRotation[2],normalize(eye-objectPosition)));
  // Variations in the supply make bright knots that travel with the plasma.
  float launch=t-age*duration;
  float knots=noise(vec2(launch*.36,seed.y*6.));
  float star=pow(hash(seed.yw),15.)*uMaterial.sparkle;
  vec3 hue=mix(uMaterial.lightColor,uMaterial.baseColor,seed.w);
  float fade=smoothstep(base,base+.46,z)*(1.-smoothstep(.64,1.,age));
  // Limit additive overexposure when looking straight down the funnel.
  float exposureFactor=1.-.96*smoothstep(.61,1.,incidence);
  tint=hue*(.21+star)*(.33+knots*knots*2.8)*fade*pow(shift,3.)*exposureFactor;
  vec3 pos=plasmaPosition(p);
  tint*=diskTransmission(pos);
  drawPlasma(pos,1.5+seed.w+star*1.5);
}`

export function galaxy() {
  const voidCore = particleObject({
    geometry: surfaceGeometry([sphere([0, 0, 0], horizon * gravitationalRadius, 46000)]),
    additive: false,
    material: particleMaterial({ color: oklch(0, 0, 0), size: 1.22 }),
  })
  const rotation = [-0.94, 0, 0.1]
  function flow(vertex, lookup, count, seed, baseColor, lightColor) {
    const geometry = seedGeometry(count, seededRandom(seed))
    geometry.lookup = lookup
    return particleObject({
      geometry,
      vertex,
      rotation,
      packed: false,
      material: particleMaterial({ baseColor, lightColor }),
    })
  }
  const disk = flow(
    diskVertex,
    trajectory(),
    1024000,
    527,
    oklch(0.58, 0.24, 25),
    oklch(0.805, 0.17, 72),
  )
  const jets = flow(
    jetVertex,
    jetTrajectory(),
    82000,
    241,
    oklch(0.56, 0.25, 264),
    oklch(0.8, 0.14, 230),
  )
  const background = dust(61000, oklch(0.2, 0.06, 23), oklch(0.668, 0.233, 35))
  background.scale = 4
  return [voidCore, disk, jets, background]
}
