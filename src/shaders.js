export const screen = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID<<1 & 2,gl_VertexID & 2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`

const common = `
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
out vec4 color;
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
  vec3 col=mix(vec3(.009,.014,.037),vec3(.017,.15,.184),pow(n,1.7));
  col+=vec3(.023,.124,.152)*air*exp(-6.*abs(ray.y+.07+n*.18));
  vec3 light=normalize(vec3(.54,.47,-.89));
  float d=length(ray-light);
  float beam=mist(vec2((ray.x-ray.y*.81)*16.+time*.025,ray.y*1.8));
  col+=vec3(.95,.58,.27)*exp(-4.*d)*(.21+.88*air+.9*beam);
  col+=vec3(1.,.84,.58)*exp(-12.*d);
  col+=vec3(.39,.115,.058)*pow(max(0.,dot(ray,normalize(vec3(-.9,-.1,-.55)))),5.)*n;
  col+=vec3(.08,.16,.19)*pow(max(0.,dot(ray,normalize(vec3(.55,.45,.72)))),4.)*air;
  col*=1.-.86*smoothstep(.06,.7,-ray.y);
  color=vec4(col,1.);
}`

const project = `
out vec3 tint;
out float blur;
vec3 camera(vec3 pos){
  return (pos-eye)*view;
}
void project(vec3 p){
  float d=-p.z;
  gl_Position=vec4(p.xy*lens*2.*vec2(res.y/res.x,1.),d*1.001-.06,d);
}
void grain(vec3 p,float size,float strength){
  project(p);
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
in vec3 tint;
in float blur;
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
  float a=mix(exp(-3.4*d),(.43+.32*smoothstep(.43,.8,d))*(1.-smoothstep(.78,1.,d)),blur);
  color=vec4(tint*a,1.);
}`

const windField = `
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
// measured from each grain's release, so the tail goes before the head.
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
void particle(vec3 surface,vec3 pos,vec3 shade,float density,float size,float strength){
  if(!core && !(picking && density>.5)){
    grain(camera(pos),size,strength);
    return;
  }
  if(density<=.001){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
  vec3 p=camera(surface);
  project(p);
  // Pick the same area the packed surface covers, even on its dark side.
  // At macro scale, gaps between glints would otherwise expose the far side.
  float closeUp=1.-smoothstep(.65,2.4,-p.z);
  float footprint=mix(size*12.,22.,closeUp);
  gl_PointSize=clamp(footprint*res.y/(-900.*p.z),1.45,44.);
  if(core)gl_Position.z+=.06*(1.-p.z/(p.z-shadowBias));
  tint=picking?vec3(1.):shade;
  blur=picking?0.:density*mix(1.,.82,closeUp);
}
`

export const whaleVertex = `#version 300 es
${common}
${project}
${windField}
layout(location=0) in vec3 point;
layout(location=1) in vec2 pattern;
layout(location=2) in vec3 normal;
layout(location=3) in float seed;
layout(location=4) in float fin;
vec3 orient(vec3 p,float pose){
  p.xy=rot(.245+.045*sin(pose*.32))*p.xy;
  p.xz=rot(.18+.085*sin(pose*.24))*p.xz;
  return p;
}
void main(){
  float r=hash(vec2(seed,31.));
  float worn=fracture(point);
  float edge=point.x*clamp(wind*4.,-1.,1.);
  float start=clamp(.395+.242*edge+.38*worn+.065*(seed-.5)-.075*pow(r,7.),.008,.77);
  // The released grains retain the swimming pose they had at release.
  float pose=time-10.*max(0.,scatter-start);
  vec3 p=point, n=normal;
  float phase=pose*1.03+2.55*p.x;
  float tail=smoothstep(.0,1.35,-p.x);
  float flap=.33*sin(pose*.76)*fin;
  vec2 shoulder=vec2(-.068,sign(p.z)*.215);
  p.yz=rot(flap*sign(p.z))*(p.yz-shoulder)+shoulder;
  n.yz=rot(flap*sign(p.z))*n.yz;
  p.y+=tail*.19*sin(phase)+.032*sin(pose*.61);
  n.xy=rot(tail*(.41*cos(phase)-.18*sin(phase)))*n.xy;
  p.z+=tail*.103*sin(phase*.65);
  float field=noise(point.xy*5.+point.z*3.+vec2(time*.13,0.));
  float grit=noise(point.xy*24.+point.z*13.);
  vec3 relative=camera(orient(p,pose));
  vec2 away=relative.xy+brush.xy*relative.z;
  float push=brush.z*(1.-smoothstep(.0,.34+.12*field,length(away)));
  push*=.55+.6*grit;
  float peel=.23*field+.14*grit+.22*tail+push*1.22;
  float q=hash(vec2(seed,72.));
  float release=smoothstep(.32,1.2,peel+pow(r,12.)*.86);
  float drift=release*(.4+q*1.25);
  vec3 axis=orient(n,pose);
  // Shadow the packed surface only. Offsetting its depth discs along with
  // the windblown glints would punch dark holes in the silhouette.
  vec3 surface=orient(p,pose);
  vec3 pos=surface;
  pos+=axis*(.0015+.0045*seed+.015*pow(r,10.));
  vec3 stream=vec3(-.78*wind,.24*sin(phase*1.3+point.z*5.+q)+.11,.3*cos(phase+point.y*5.));
  pos+=view*vec3(rot(1.45*push)*away*(.85+q)*push,seed*.22*push);
  pos+=drift*((1.-.79*push)*stream+vec3(seed-.5,q-.5,r-.5)*(.3+scatter+push*.65)+axis*.2);
  pos.yz+=drift*.16*vec2(cos(phase+q*5.+drift*6.),sin(phase+q*5.+drift*6.));
  float age=erode(pos,point,axis,start,vec3(q,r,seed));
  float airborne=smoothstep(.0,.075,age);
  vec3 V=normalize(eye-pos);
  float facing=dot(axis,V);
  float rim=pow(1.-clamp(abs(facing),0.,1.),3.);
  float light=clamp(dot(axis,sun)*.61+.46,0.,1.);
  float shine=pow(max(dot(axis,normalize(V+sun)),0.),13.);
  float vein=.45+.55*noise(vec2(point.x*6.,point.y*30.+point.z*16.+field*3.));
  vec3 bronze=vec3(.57,.185,.062);
  vec3 gold=vec3(1.,.59,.205);
  vec3 ice=vec3(.155,.66,.74);
  vec3 shade=mix(bronze,ice,smoothstep(.05,.48,-axis.y+.19*field));
  vec3 hue=mix(shade,gold,smoothstep(.23,.77,light));
  hue=mix(hue,vec3(1.,.868,.625),clamp(shine+.47*rim+.31*pattern.x,0.,1.));
  float lum=(.115+.7*light*light+.39*shine+.82*rim+.48*pattern.x)*pattern.y;
  float twinkle=pow(max(0.,sin(seed*257.+time*2.5)),16.);
  float glint=pow(q,9.)*(.5+twinkle*1.9);
  tint=hue*lum*vein*(.22+1.35*seed+glint*2.);
  tint+=vec3(.85,.42,.14)*glint*.17;
  tint*=mix(.32,1.,smoothstep(-.48,.04,facing));
  tint*=1.-.58*smoothstep(.43,1.,light);
  tint*=1.-.52*smoothstep(.56,1.,abs(view[2].x));
  float front=smoothstep(0.,.055,scatter)*(1.-smoothstep(.0,.064,abs(scatter-start)));
  vec3 ash=mix(vec3(.89,.29,.104),vec3(1.,.77,.44),q);
  ash=mix(ash,ice*.84,smoothstep(.05,.55,-axis.y)*.76);
  tint+=ash*(.16+.67*glint)*front;
  tint=mix(tint,ash*(.17+.76*seed+glint)*(.54+field),airborne*.74);
  tint*=1.-smoothstep(.092,.23,age);
  float density=.90*(1.-smoothstep(.006,.048,age))*(1.-smoothstep(.004,.06,drift));
  vec3 base=hue*lum*.24*vein+vec3(.009,.013,.019);
  particle(surface,pos,base,density,.89+seed*.94+glint*.83+airborne*.47,1.06+drift*.47);
}`

export const world = `#version 300 es
${common}
${project}
layout(location=0) in vec4 seed;
uniform int layer;
const float tau=6.2831853;
void main(){
  float u=seed.x,v=seed.y,r=seed.z,q=seed.w;
  float size=1.5;
  float spark=pow(q,16.);
  vec3 p;
  if(layer==0){
    // Undulating shoals of copper and turquoise sand.
    float x=10.*(u-.5);
    float z=7.*(v-.5);
    float t=time*.26;
    float w=x*.96+sin(z*1.45+t)*.53;
    float wave=sin(3.*w+t)+.56*sin(4.2*z+1.6*w-t)+.27*sin(w*7.-z*4.+t);
    float h=-1.03+wave*.14+.027*sin(12.*w+4.*z+t)+.044*noise(vec2(x,z)*7.);
    p=vec3(x,h+.07*pow(r,5.),z);
    float crest=smoothstep(.06,1.7,wave);
    tint=mix(vec3(.036,.22,.28),vec3(.79,.31,.103),smoothstep(.25,.9,noise(vec2(x*.73,z*.63))));
    tint=mix(tint,vec3(1.,.68,.37),crest*crest);
    tint*=(.11+crest*.88)*(.42+r+spark*3.)*(1.-smoothstep(2.1,4.,length(p.xz)));
    size=1.+spark*2.3+r;
  }else if(layer==1){
    // Split streams that share the sweeping rhythm of the tail.
    float band=floor(v*11.);
    float k=fract(v*11.)-.5;
    float a=band*2.4;
    u=fract(u+flow*.042*(1.+.12*sin(a)+.036*r));
    float x=1.12-u*5.;
    float wave=time*.63+x*1.78+sin(a)*1.9;
    float width=.11+.31*u+.093*cos(wave*2.+a);
    float fluff=(r-.5)*(.17+pow(q,5.)*.85);
    float y=.14*x+(.135+.24*u)*sin(wave)+width*(k+fluff)+.06*sin(7.*k+a+x*1.5+time*.48)+.29*cos(a)-.135;
    float z=-.5+.46*sin(a)+.28*sin(wave*.7)+fluff;
    p=vec3(x,y,z);
    p.y+=.053*sin(4.*x+2.*z+time*.61+a)+.022*sin(9.*x+time+a+2.*k);
    tint=mix(vec3(.9,.14,.055),vec3(1.,.58,.205),.5+.5*cos(a));
    if(band==4.||band==7.||band==9.) tint=vec3(.07,.47,.58);
    float brightness=.18+1.4*pow(1.-2.*abs(k),6.)+spark;
    tint*=brightness*(.26+r)*smoothstep(.14,.46,u)*(1.-smoothstep(.71,1.,u));
    size=1.09+1.04*r+1.7*spark;
  }else{
    float a=tau*u, y=2.*v-1.;
    p=vec3(sqrt(1.-y*y)*cos(a),y,sqrt(1.-y*y)*sin(a))*(1.48+7.2*r);
    p.x+=.34*wind*sin(p.z+time*.25);
    p.y+=.15*sin(p.x+time*.32);
    float shimmer=.78+.22*sin(time*1.72+v*133.);
    tint=mix(vec3(.16,.45,.62),vec3(1.,.61,.27),hash(seed.zx));
    tint*=shimmer*(.24+.7*q+spark);
    size=1.+q+spark*2.9;
  }
  grain(camera(p),size,1.);
}`

// The planet, its satellites, and every orbit consist of individual grains.
export const orrery = `#version 300 es
${common}
${project}
${windField}
layout(location=0) in vec4 seed;
void main(){
  float a=6.2831853*seed.x, y=2.*seed.y-1., q=seed.z, r=seed.w;
  vec3 center=vec3(1.12,1.135,-1.75);
  vec2 radial=vec2(cos(a),sin(a));
  vec3 gold=vec3(1.,.59,.215);
  vec3 surface,pos,n;
  float size,density;
  float flicker=.6+.4*sin(20.*r+time*1.5);
  if(gl_VertexID<82000){
    int body=gl_VertexID<76500?0:(gl_VertexID<80500?1:2);
    float radius=.38;
    if(body!=0){
      float t=body==1?time*.062+2.7:time*-.047-.67;
      center.xy+=vec2(cos(t),sin(t))*(body==1?.564:.876);
      radius=body==1?.063:.028;
    }
    float h=sqrt(max(0.,1.-y*y));
    n=vec3(h*radial.x,y,h*radial.y);
    vec3 local=n;
    n.xz=rot(.042*time)*n.xz;
    float band=noise(vec2(y*10.+local.x*1.7,local.z*2.));
    float shed=pow(q,22.)*(.05+.24*band);
    surface=center+n*radius;
    pos=center+n*radius*(1.+.021*(r-.5)+shed);
    pos.x-=wind*shed*radius;
    float light=max(0.,dot(n,normalize(vec3(.84,.61,-.49))));
    float rim=pow(1.-abs(dot(n,normalize(eye-pos))),3.);
    vec3 metal=mix(vec3(.052,.19,.25),gold,smoothstep(.03,.49,light+.19*band));
    tint=metal*(.058+light*1.35+rim*(.085+1.1*light))*(.3+1.45*r)*(.35+band);
    tint+=vec3(1.,.76,.39)*pow(r,18.)*flicker*(.07+light);
    size=(1.3+q*1.4)*(body==0?1.:.74);
    density=.83*(1.-smoothstep(.005,.024,shed));
  }else{
    float radius=q<.25?.564:q<.67?.876:q<.83?.91:1.16;
    if(q>.94){
      float tick=floor(240.*seed.x);
      float angle=tick*6.2831853/240.;
      radial=vec2(cos(angle),sin(angle));
      radius=.876+seed.y*(mod(tick,10.)<.5?.036:.014);
    }
    n=vec3(radial,0.);
    pos=center+n*(radius+(r-.5)*.009);
    pos.z+=y*.006;
    surface=pos;
    size=1.15+r;
    density=0.;
    tint=gold*(.17+.46*r*r)*(.59+.41*sin(a*3.-time*.18))*(.64+flicker);
  }
  vec3 rel=pos-center;
  float start=clamp(.57+.19*rel.x*clamp(wind*4.,-1.,1.)+.26*fracture(rel)+.065*(q-.5),.24,.79);
  float age=erode(pos,rel,n,start,vec3(q,r,seed.x));
  float lift=smoothstep(.0,.054,age);
  tint+=gold*(.05+.51*pow(r,4.))*lift;
  tint*=1.-smoothstep(.06,.21,age);
  particle(surface,pos,vec3(.008,.019,.028)+tint*.084,density*(1.-smoothstep(.0,.04,age)),size,1.);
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
  vec3 c=texture(source,uv).rgb;
  vec4 nearGlow=texture(soft,uv),farGlow=texture(haze,uv);
  vec3 sm=nearGlow.rgb,wide=farGlow.rgb;
  // Soften the silhouettes of dense particle clusters. Empty sky
  // already has independently defocused grains at many different depths.
  float d=distanceAt(uv);
  float coc=surfaceBlur(d);
  if(d>59.)coc=max(nearGlow.a*48.,farGlow.a*18.);
  c=mix(c,sm,smoothstep(.7,7.,coc));
  c=mix(c,wide,smoothstep(7.,33.,coc)*.85);
  c+=.64*sm*sm+.55*wide*wide+.13*wide;
  c*=1.12-.94*dot(uv-.5,uv-.5);
  c=min(c,vec3(.74))+.30*(1.-exp(-max(vec3(0.),c-.74)*3.33));
  c+=.027*(hash(gl_FragCoord.xy+floor(time*12.))-.5);
  color=vec4(c,1.);
}`
