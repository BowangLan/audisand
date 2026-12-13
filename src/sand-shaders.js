import { common, project } from "./shaders.js"
import { materialGLSL } from "./material.js"

// Project one disc per physical sphere. The fragment shader reconstructs
// the curved face for lighting and depth, including when picking.
export const sphereVertex = `#version 300 es
${common}
${project}
layout(location=0) in vec4 centerRadius;
layout(location=1) in vec4 marking;
layout(location=2) in float visibility;
out float light;
out vec4 surface;
out vec3 bodyColor;
void main(){
  vec3 p=camera(worldPoint(centerRadius.xyz));
  float r=centerRadius.w*objectScale*uMaterial.size;
  project(p);
  gl_PointSize=max(1.,2.*r*res.y*lens/(-p.z));
  float seed=marking.w;
  float ice=smoothstep(.04,.58,marking.x);
  vec3 pigment=mix(uMaterial.baseColor,uMaterial.lightColor,.48+.4*seed);
  pigment=mix(pigment,uMaterial.undersideColor,ice);
  pigment=mix(pigment,uMaterial.highlightColor,clamp(.56*marking.y,0.,1.));
  bodyColor=pigment*uMaterial.color*marking.z*mix(1.,.48+.94*seed,uMaterial.grainVariation);
  light=.34+.66*visibility;
  surface=vec4(-p.z,r,seed,marking.y);
}`

export const sphereFragment = `#version 300 es
${common}
${materialGLSL}
in vec4 surface;
in float light;
in vec3 bodyColor;
out vec4 color;
void main(){
  vec2 p=(gl_PointCoord*2.-1.)*vec2(1.,-1.);
  float d=dot(p,p);
  if(d>1.)discard;
  vec3 normal=vec3(p,sqrt(1.-d));
  float depth=surface.x-surface.y*normal.z;
  if(depth<.03)discard;
  // The lens postprocess subtracts shadowBias from the core depth.
  gl_FragDepth=1.0005-.03/(depth+(picking?0.:shadowBias));
  vec3 L=normalize(vec3(.65,1.,.26))*view;
  float diffuse=max(0.,dot(normal,L));
  float shine=pow(max(0.,dot(normal,normalize(L+vec3(0.,0.,1.)))),uMaterial.shininess);
  float seed=surface.z;
  float roughness=hash(floor(p*9.)+seed*65.);
  float glint=uMaterial.sparkle*pow(seed,uMaterial.sparkleExponent)
            *(.6+.4*sin(time*uMaterial.sparkleSpeed*2.3+seed*135.));
  vec3 c=bodyColor*(uMaterial.ambient+uMaterial.diffuse*diffuse+.15*normal.z);
  c+=uMaterial.highlightColor*shine*(.55*uMaterial.reflectivity+glint);
  c+=bodyColor*(.07*uMaterial.rim*d+.11*surface.w+glint*.46);
  c*=light*(.74+.52*roughness);
  color=vec4(c*exposure*uMaterial.emission,uMaterial.opacity);
}`

// A flat bed at the contact plane. Keep it sparse enough to see the pile.
export const bedVertex = `#version 300 es
${common}
${project}
layout(location=0) in vec4 seed;
void main(){
  vec3 p=worldPoint(vec3((seed.x-.5)*5.,0.,(seed.y-.5)*3.));
  float fade=1.-smoothstep(1.15,2.45,length(p.xz));
  float wave=noise(p.xz*vec2(2.2,8.)+1.3*noise(p.xz*3.));
  tint=mix(uMaterial.baseColor,uMaterial.lightColor,wave*wave);
  tint*=fade*(.04+.23*seed.z+.46*pow(seed.w,12.));
  grain(camera(p),1.+seed.z*.9,1.);
}`
