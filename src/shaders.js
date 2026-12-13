import { glslOklch } from "./color.js"
import { materialGLSL } from "./material.js"

export const screen = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID<<1 & 2,gl_VertexID & 2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`

export const common = `
precision highp float;
uniform mat3 view;
uniform vec3 eye;
uniform vec2 res;
uniform vec3 brush;
uniform float time, flow, scatter, wind, focus, lens, aperture, exposure;
uniform bool picking;
// Approximate the diameter of the circle of confusion at 900px high.
// The tolerance gives the normal viewing aperture a small sharp zone.
float defocus(float distance){
  float delta=abs(1.-focus/distance);
  return max(0.,delta-.012*aperture)*56./aperture;
}
// Allow glints to overlap nearby grains without losing the far-side shadow.
// Only the shadow pass uses this bias. Lens picking reads actual surface depths.
const float shadowBias=.105;
float surfaceBlur(float depth){
  return depth>59.?0.:defocus(max(.03,depth-shadowBias))*res.y/900.;
}
const vec3 sun=vec3(.55,.71,-.44);
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
`

export const sky = `#version 300 es
${common}
in vec2 uv;
uniform int skyStyle;
out vec4 color;
// Neutral base for the gallery skies. Whale has its own blue-black base.
const vec3 night=${glslOklch(0.08, 0, 0)};
float mist(vec2 p){
  float sum=0., amp=.5;
  for(int i=0;i<5;i++){
    sum+=amp*noise(p);
    p=rot(.75)*p*2.08+5.;
    amp*=.51;
  }
  return sum;
}
void main(){
  vec2 xy=(uv-.5)*vec2(res.x/res.y,1.)/lens;
  vec3 ray=normalize(view*vec3(xy,-1.));
  vec2 st=vec2(ray.x+.55*ray.z,ray.y+.33*ray.z);
  float n=mist(st*vec2(3.,6.)+vec2(time*.006,2.3));
  float air=mist(st*6.+n*1.8);
  if(skyStyle==1){
    vec3 source=normalize(vec3(-.42,.54,-1.));
    float light=exp(-3.6*distance(ray,source));
    float shaft=(ray.x+.42)/max(.13,.62-ray.y);
    float shafts=mist(vec2(shaft*4.2+time*.053,ray.z+air*.13));
    vec3 water=night+${glslOklch(0.235, 0.062, 245)}*n;
    water+=${glslOklch(0.82, 0.148, 211)}*light*(.24+1.6*shafts*shafts);
    water+=${glslOklch(0.34, 0.136, 14)}*air*exp(-4.*distance(ray,normalize(vec3(.57,.16,-1.))));
    color=vec4(water*smoothstep(-.65,.13,ray.y),0.);
    return;
  }
  if(skyStyle==2){
    float h=ray.y+.088;
    vec3 dusk=mix(${glslOklch(0.165, 0.066, 273)},${glslOklch(0.59, 0.187, 34)},exp(-5.2*abs(h)));
    vec3 toSun=normalize(vec3(0.,.13,0.)-eye);
    float halo=exp(-11.*length(ray-toSun))*(1.-smoothstep(.36,.74,scatter));
    dusk*=.35+.78*air;
    dusk+=${glslOklch(0.76, 0.18, 60)}*halo;
    // Successive ridges extend the grain field to the horizon.
    vec2 terrain=ray.xz*5.;
    for(int i=0;i<3;i++){
      float k=float(i);
      float ridge=mist(terrain+k*7.)*(.068+.02*k)-.025-.029*k;
      vec3 far=mix(${glslOklch(0.3, 0.102, 17)},${glslOklch(0.158, 0.046, 267)},k*.46);
      dusk=mix(dusk,far,1.-smoothstep(ridge-.004,ridge+.004,h));
    }
    color=vec4(mix(night,dusk,smoothstep(-.16,.01,h)),0.);
    return;
  }
  if(skyStyle>=3){
    vec3 colorA=${glslOklch(0.704, 0.202, 45)}, colorB=${glslOklch(0.186, 0.072, 32)};
    vec3 source=normalize(-eye);
    float glow=.74*exp(-14.*length(ray-source));
    if(skyStyle==4){
      colorB=${glslOklch(0.16, 0.045, 26)};
      glow*=.16;
    }else if(skyStyle==5){
      colorA=${glslOklch(0.696, 0.214, 36)};
      colorB=${glslOklch(0.17, 0.048, 26)};
      glow=exp(-4.1*distance(ray,normalize(vec3(.54,.33,-1.))));
    }else if(skyStyle==6){
      colorA=${glslOklch(0.718, 0.196, 48)};
      colorB=${glslOklch(0.31, 0.057, 215)};
      glow=exp(-4.6*distance(ray,normalize(vec3(.42,.42,-1.))));
    }
    if(skyStyle<=4)glow*=1.-smoothstep(.38,.73,scatter);
    color=vec4(night+colorB*n*air+colorA*glow*(.44+1.85*air),0.);
    return;
  }
  // Whale: blue-black sky, cool mist and a copper sun.
  vec3 col=mix(${glslOklch(0.105, 0.022, 269)},${glslOklch(0.25, 0.045, 219)},pow(n,1.7));
  col+=${glslOklch(0.226, 0.038, 219)}*air*exp(-6.*abs(ray.y+.07+n*.18));
  vec3 light=normalize(vec3(.54,.47,-.89));
  float d=length(ray-light);
  float beam=mist(vec2((ray.x-ray.y*.81)*16.+time*.025,ray.y*1.8));
  col+=${glslOklch(0.75, 0.157, 58)}*exp(-4.*d)*(.21+.88*air+.9*beam);
  col+=${glslOklch(0.895, 0.1, 79)}*exp(-12.*d);
  col+=${glslOklch(0.345, 0.115, 33)}*pow(max(0.,dot(ray,normalize(vec3(-.9,-.1,-.55)))),5.)*n;
  col+=${glslOklch(0.27, 0.034, 224)}*pow(max(0.,dot(ray,normalize(vec3(.55,.45,.72)))),4.)*air;
  col*=1.-.86*smoothstep(.06,.7,-ray.y);
  color=vec4(col,0.);
}`

export const project = `
${materialGLSL}
uniform vec3 objectPosition;
uniform mat3 objectRotation;
uniform float objectScale;
vec3 worldPoint(vec3 point){
  return objectPosition+objectRotation*point*objectScale;
}
out vec3 tint;
out float blur;
out float looseLight;
vec3 camera(vec3 pos){
  return (pos-eye)*view;
}
void project(vec3 p){
  looseLight=0.;
  float d=-p.z;
  gl_Position=vec4(p.xy*lens*2.*vec2(res.y/res.x,1.),d*1.001-.06,d);
}
void grain(vec3 p,float size,float strength){
  project(p);
  tint*=uMaterial.color*uMaterial.emission*uMaterial.opacity;
  size*=uMaterial.size;
  float scale=res.y/900.;
  // Loose grains are picked at their centers, independently of their bokeh.
  if(picking){
    gl_PointSize=clamp(2.2*scale,1.5,4.);
    blur=0.;
    return;
  }
  float coc=min(16.,defocus(-p.z));
  float diameter=max(1.12,size*scale*clamp(-3.6/p.z,.6,3.));
  gl_PointSize=diameter+coc*scale;
  blur=smoothstep(.0,4.,coc);
  tint*=exposure*strength*pow(diameter/gl_PointSize,mix(1.65,1.92,smoothstep(3.,13.,coc)));
}
`
export const grainFragment = `#version 300 es
precision highp float;
${materialGLSL}
in vec3 tint;
in float blur;
in float looseLight;
uniform bool picking,core;
out vec4 color;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float d=dot(p,p);
  if(d>1. || (picking && max(max(tint.r,tint.g),tint.b)<.025))discard;
  if(core){
    // Taper the depth footprint, so a disc edge cannot mask a nearer center.
    float closeUp=1.-smoothstep(.65,2.4,1./gl_FragCoord.w);
    float weight=mix(1.-smoothstep(.55,1.,d),exp(-2.8*d)*(1.-smoothstep(.65,1.,d)),closeUp);
    float taper=max(closeUp*d*d,1.-smoothstep(0.,.5,blur));
    gl_FragDepth=mix(gl_FragCoord.z,1.,taper);
    color=vec4(tint,blur*weight);
    return;
  }
  gl_FragDepth=gl_FragCoord.z;
  float a=mix(exp(-uMaterial.falloff*d),(.43+.32*smoothstep(.43,.8,d))*(1.-smoothstep(.78,1.,d)),blur);
  color=vec4(tint*a,looseLight*a);
}`

export const windField = `
// Both sculptures erode in their own material coordinates. Coarse noise
// removes whole patches, finer octaves fray their edges grain by grain.
uniform bool core;
float fracture(vec3 p){
  vec2 st=p.xy+vec2(.67,-.42)*p.z;
  float layers=noise(st*3.8)*.51+noise(rot(.74)*st*9.6)*.28
             +noise(st*26.)*.14+noise(st*65.)*.07;
  return layers-.5;
}

// An analytic path makes the breakup reversible and scrubbable. Age is
// measured from each grain's release, so the sweep can be reversed.
float erode(inout vec3 pos, vec3 material, vec3 n, float start, vec3 rnd){
  float age=max(0.,scatter-start);
  if(age==0.)return 0.;
  float loose=smoothstep(0.,.048,age);
  float speed=.48+.52*abs(wind);
  float direction=-clamp(wind*4.,-1.,1.);
  float gust=sin(material.y*14.+material.z*7.+material.x*3.+time*.51);
  float lane=material.y*9.+material.z*4.+gust*.6;
  float travel=age*(2.9+age*15.)*(.71+.53*rnd.x+.12*gust);
  float swirl=lane+travel*3.6-time*.54;
  // Rotate neighboring paths about the wind axis, then expand the plume.
  vec2 eddy=vec2(sin(swirl)+.53*cos(2.1*swirl+gust),cos(swirl));
  vec2 lift=vec2(.38+.41*sin(lane+time*.44),.19*sin(lane*1.27));
  // A finer curl running through the main current keeps filaments visible.
  float ripple=lane*3.7+travel*5.2+material.x*9.-time*.71;
  eddy+=.24*vec2(cos(ripple),sin(ripple*1.32));
  float spray=.12+1.65*pow(rnd.y,5.);
  vec3 drift=vec3(direction*travel*speed,age*(lift+eddy*1.21));
  drift+=age*spray*vec3(rnd.z-.5,rnd.x-.5,rnd.y-.54)*1.7;
  drift+=n*(.053*loose*rnd.z+age*.48);
  pos+=drift;
  return age;
}

// Depth only belongs to the packed parts of a sculpture. The core disc
// sits slightly behind its glint, so neighboring grains can catch light.
void particle(vec3 surface,vec3 pos,vec3 shade,float density,float packedUntil,float size,float strength){
  // Retract the packed footprint as the grain loosens. Once it lifts off,
  // its old position must contribute neither depth nor lens blur.
  float coverage=1.-smoothstep(max(0.,packedUntil-.024),packedUntil,scatter);
  density*=coverage;
  if(!core && !(picking && density>.5)){
    grain(camera(pos),size,strength);
    // The lens has already spread these glints according to their own depth.
    looseLight=(1.-coverage)*min(2.,dot(tint,vec3(1.5)));
    return;
  }
  if(density<=.001){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
  vec3 p=camera(surface);
  project(p);
  // Pick the same area the packed surface covers, even on its dark side.
  // At macro scale, gaps between glints would otherwise expose the far side.
  float closeUp=1.-smoothstep(.65,2.4,-p.z);
  float footprint=mix(size*12.,22.,closeUp)*uMaterial.size;
  gl_PointSize=clamp(footprint*res.y/(-900.*p.z),1.45,44.)*sqrt(coverage);
  if(core)gl_Position.z+=.06*(1.-p.z/(p.z-shadowBias));
  tint=picking?vec3(1.):shade*uMaterial.color;
  blur=picking?0.:density*uMaterial.opacity*mix(1.,.82,closeUp);
}
`

// Motion is independent of the geometry and material. It runs in local space.
export function surfaceVertex(
  motion = `
void deform(inout vec3 p,inout vec3 n,float pose,inout float phase,inout float wake){}
`,
) {
  return `#version 300 es
${common}
${project}
${windField}
layout(location=0) in vec3 point;
layout(location=1) in vec2 pattern;
layout(location=2) in vec3 normal;
layout(location=3) in float seed;
layout(location=4) in float weight;
uniform float shedding;
${surfaceLighting}
${motion}
void main(){
  float r=hash(vec2(seed,31.));
  float worn=fracture(point);
  float edge=point.x*clamp(wind*4.,-1.,1.);
  float front=.395+.242*edge+.38*worn-.075*pow(r,7.);
  float start=clamp(front+.065*(seed-.5),.008,.77);
  // A late grain may linger, but cannot hold up a patch of surface alone.
  float packedUntil=min(start,max(.008,front));
  // The released grains retain the pose they had at release.
  float pose=time-10.*max(0.,scatter-start);
  vec3 p=point, n=normal;
  float phase=pose, wake=0.;
  deform(p,n,pose,phase,wake);
  vec3 surface=worldPoint(p);
  vec3 axis=objectRotation*n;
  float field=noise(point.xy*5.+point.z*3.+vec2(time*.13,0.));
  float grit=noise(point.xy*24.+point.z*13.);
  vec3 relative=camera(surface);
  vec2 away=relative.xy+brush.xy*relative.z;
  float push=brush.z*(1.-smoothstep(.0,.34+.12*field,length(away)));
  push*=.55+.6*grit;
  float peel=.23*field+.14*grit+wake;
  float q=hash(vec2(seed,72.));
  float release=smoothstep(.32,1.2,shedding*(peel+pow(r,12.)*.86)+push*1.22);
  float drift=release*(.4+q*1.25);
  // Shadow the packed surface only. Offsetting its depth discs along with
  // the windblown glints would punch dark holes in the silhouette.
  vec3 pos=surface;
  pos+=axis*(.0015+.0045*seed+.015*pow(r,10.));
  vec3 stream=vec3(-.78*wind,.24*sin(phase*1.3+point.z*5.+q)+.11,.3*cos(phase+point.y*5.));
  pos+=view*vec3(rot(1.45*push)*away*(.85+q)*push,seed*.22*push);
  pos+=drift*((1.-.79*push)*stream+vec3(seed-.5,q-.5,r-.5)*(.3+scatter+push*.65)+axis*.2);
  pos.yz+=drift*.16*vec2(cos(phase+q*5.+drift*6.),sin(phase+q*5.+drift*6.));
  float age=erode(pos,point,axis,start,vec3(q,r,seed));
  float airborne=smoothstep(.0,.075,age);
  shadeSurface(surface,pos,axis,field,q,drift,start,packedUntil,age,airborne);
}`
}

const surfaceLighting = `
void shadeSurface(vec3 surface,vec3 pos,vec3 axis,float field,float q,float drift,float start,float packedUntil,float age,float airborne){
  vec3 V=normalize(eye-pos);
  float facing=dot(axis,V);
  float rim=uMaterial.rim*pow(1.-clamp(abs(facing),0.,1.),3.);
  float light=clamp(dot(axis,sun)*.61+.46,0.,1.);
  float shine=uMaterial.reflectivity*pow(max(dot(axis,normalize(V+sun)),0.),uMaterial.shininess);
  float vein=.45+.55*noise(vec2(point.x*6.,point.y*30.+point.z*16.+field*3.));
  vec3 ice=uMaterial.undersideColor;
  vec3 shade=mix(uMaterial.baseColor,ice,smoothstep(.05,.48,-axis.y+.19*field));
  vec3 hue=mix(shade,uMaterial.lightColor,smoothstep(.23,.77,light));
  hue=mix(hue,uMaterial.highlightColor,clamp(shine+.47*rim+.31*pattern.x,0.,1.));
  float lum=(uMaterial.ambient+uMaterial.diffuse*light*light+.39*shine+.82*rim+.48*pattern.x)*pattern.y;
  float twinkle=pow(max(0.,sin(seed*257.+time*uMaterial.sparkleSpeed*2.5)),16.);
  float glint=uMaterial.sparkle*pow(q,uMaterial.sparkleExponent)*(.5+twinkle*1.9);
  tint=hue*lum*vein*(mix(1.,.22+1.35*seed,uMaterial.grainVariation)+glint*2.);
  tint+=uMaterial.sparkleColor*glint*.17;
  tint*=mix(.32,1.,smoothstep(-.48,.04,facing));
  tint*=1.-.58*smoothstep(.43,1.,light);
  tint*=1.-.52*smoothstep(.56,1.,abs(view[2].x));
  float front=smoothstep(0.,.055,scatter)*(1.-smoothstep(.0,.064,abs(scatter-start)));
  vec3 ash=mix(uMaterial.dustColor,uMaterial.dustLightColor,q);
  ash=mix(ash,ice*.84,smoothstep(.05,.55,-axis.y)*.76);
  tint+=ash*(.16+.67*glint)*front;
  tint=mix(tint,ash*(.17+.76*seed+glint)*(.54+field),airborne*.74);
  tint*=1.-smoothstep(.092,.23,age);
  float density=.90*(1.-smoothstep(.004,.06,drift));
  vec3 base=hue*lum*.24*vein+${glslOklch(0.105, 0, 0)};
  particle(surface,pos,base,density,packedUntil,.89+seed*uMaterial.sizeVariation+glint*.83+airborne*.47,1.06+drift*.47);
}`

// Inverse of the perspective depth mapping used by project().
const depth = `
uniform highp sampler2D depths;
float distanceAt(vec2 coord){
  return .03/(1.0005-texture(depths,coord).r);
}
`
export const diffuse = `#version 300 es
${common}
${depth}
uniform bool firstPass;
in vec2 uv;
uniform sampler2D source;
uniform vec2 stepUV;
out vec4 color;
void main(){
  vec4 sum=texture(source,uv)*.227;
  for(int i=-1;i<=1;i+=2){
    vec2 d=stepUV*float(i);
    sum+=texture(source,uv+1.385*d)*.316;
    sum+=texture(source,uv+3.231*d)*.0705;
  }
  // Carry the defocus radius through the bloom buffers. This lets an
  // out-of-focus silhouette soften across its edge into the background.
  if(firstPass){
    sum.a=min(1.,surfaceBlur(distanceAt(uv))/32.);
  }
  color=sum;
}`

// WebGL readPixels cannot read DEPTH_COMPONENT directly. Encode a tiny
// neighborhood as unsigned fixed-point distance for one read per tap.
export const sampleDepth = `#version 300 es
precision highp float;
${depth}
uniform vec2 origin;
out vec4 color;
void main(){
  float d=distanceAt((origin+gl_FragCoord.xy)/vec2(textureSize(depths,0)));
  float scaled=floor(d*1000.+.5);
  color=vec4(floor(scaled/256.),mod(scaled,256.),0.,255.)/255.;
}`

export const film = `#version 300 es
${common}
${depth}
uniform sampler2D source,soft,haze;
in vec2 uv;
out vec4 color;
void main(){
  vec4 scene=texture(source,uv);
  vec3 c=scene.rgb;
  vec4 nearGlow=texture(soft,uv),farGlow=texture(haze,uv);
  vec3 sm=nearGlow.rgb,wide=farGlow.rgb;
  // Soften the silhouettes of dense particle clusters. Empty sky
  // already has independently defocused grains at many different depths.
  float d=distanceAt(uv);
  float coc=surfaceBlur(d);
  if(d>59.)coc=max(nearGlow.a*48.,farGlow.a*18.);
  c=mix(c,sm,smoothstep(.7,7.,coc));
  c=mix(c,wide,smoothstep(7.,33.,coc)*.85);
  // Don't apply the remaining surface's blur to loose grains in front of it.
  c=mix(c,scene.rgb,scene.a);
  c+=.64*sm*sm+.55*wide*wide+.13*wide;
  c*=1.12-.94*dot(uv-.5,uv-.5);
  c=min(c,vec3(.74))+.30*(1.-exp(-max(vec3(0.),c-.74)*3.33));
  // Fade residual bloom to neutral in the deepest shadows. Use the brightest
  // channel so saturated grains retain their color even at low luma.
  float peak=max(c.r,max(c.g,c.b));
  c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,smoothstep(.05,.15,peak));
  c+=.027*(hash(gl_FragCoord.xy+floor(time*12.))-.5);
  color=vec4(c,1.);
}`
