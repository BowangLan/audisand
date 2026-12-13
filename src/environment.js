import { glslOklch } from "./color.js"
import { common, project, windField } from "./shaders.js"

export const world = `#version 300 es
${common}
${project}
layout(location=0) in vec4 seed;
uniform int layer;
const float tau=6.2831853;
void main(){
  float u=seed.x,v=seed.y,r=seed.z,q=seed.w;
  float size=1.5;
  float spark=uMaterial.sparkle*pow(q,uMaterial.sparkleExponent);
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
    tint=mix(uMaterial.baseColor,uMaterial.lightColor,smoothstep(.25,.9,noise(vec2(x*.73,z*.63))));
    tint=mix(tint,uMaterial.highlightColor,crest*crest);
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
    tint=mix(uMaterial.baseColor,uMaterial.lightColor,.5+.5*cos(a));
    if(band==4.||band==7.||band==9.) tint=uMaterial.highlightColor;
    float brightness=.18+1.4*pow(1.-2.*abs(k),6.)+spark;
    tint*=brightness*(.26+r)*smoothstep(.14,.46,u)*(1.-smoothstep(.71,1.,u));
    size=1.09+1.04*r+1.7*spark;
  }else{
    float a=tau*u, y=2.*v-1.;
    p=vec3(sqrt(1.-y*y)*cos(a),y,sqrt(1.-y*y)*sin(a))*(1.48+7.2*r);
    p.x+=.34*wind*sin(p.z+time*.25);
    p.y+=.15*sin(p.x+time*.32);
    float shimmer=.78+.22*sin(time*uMaterial.sparkleSpeed*1.72+v*133.);
    tint=mix(uMaterial.baseColor,uMaterial.lightColor,hash(seed.zx));
    tint*=shimmer*(.24+.7*q+spark);
    size=1.+q+spark*2.9;
  }
  grain(camera(worldPoint(p)),size,1.);
}`

// The planet, its satellites, and every orbit consist of individual grains.
export const orrery = `#version 300 es
${common}
${project}
${windField}
layout(location=0) in vec4 seed;
void main(){
  float a=6.2831853*seed.x, y=2.*seed.y-1., q=seed.z, r=seed.w;
  vec3 center=objectPosition;
  vec2 radial=vec2(cos(a),sin(a));
  vec3 gold=uMaterial.lightColor;
  vec3 surface,pos,n;
  float size,density;
  float flicker=.6+.4*sin(20.*r+time*uMaterial.sparkleSpeed*1.5);
  if(gl_VertexID<82000){
    int body=gl_VertexID<76500?0:(gl_VertexID<80500?1:2);
    float radius=.38;
    if(body!=0){
      float t=body==1?time*.062+2.7:time*-.047-.67;
      center+=objectRotation*vec3(cos(t),sin(t),0.)*(body==1?.564:.876)*objectScale;
      radius=body==1?.063:.028;
    }
    float h=sqrt(max(0.,1.-y*y));
    n=vec3(h*radial.x,y,h*radial.y);
    vec3 local=n;
    n.xz=rot(.042*time)*n.xz;
    float band=noise(vec2(y*10.+local.x*1.7,local.z*2.));
    float shed=pow(q,22.)*(.05+.24*band);
    n=objectRotation*n;
    radius*=objectScale;
    surface=center+n*radius;
    pos=center+n*radius*(1.+.021*(r-.5)+shed);
    pos.x-=wind*shed*radius;
    float light=max(0.,dot(n,normalize(vec3(.84,.61,-.49))));
    float rim=pow(1.-abs(dot(n,normalize(eye-pos))),3.);
    vec3 metal=mix(uMaterial.baseColor,gold,smoothstep(.03,.49,light+.19*band));
    tint=metal*(.058+light*1.35+uMaterial.rim*rim*(.085+1.1*light))*(.3+1.45*r)*(.35+band);
    tint+=uMaterial.sparkleColor*uMaterial.sparkle*pow(r,uMaterial.sparkleExponent)*flicker*(.07+light);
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
    n=objectRotation*vec3(radial,0.);
    pos=center+(n*(radius+(r-.5)*.009)+objectRotation[2]*(y*.006))*objectScale;
    surface=pos;
    size=1.15+r;
    density=0.;
    tint=gold*(.17+.46*r*r)*(.59+.41*sin(a*3.-time*.18))*(.64+flicker);
  }
  vec3 rel=pos-center;
  float front=.57+.19*rel.x*clamp(wind*4.,-1.,1.)+.26*fracture(rel);
  float start=clamp(front+.065*(q-.5),.24,.79);
  float packedUntil=min(start,max(.24,front));
  float age=erode(pos,rel,n,start,vec3(q,r,seed.x));
  float lift=smoothstep(.0,.054,age);
  tint+=gold*(.05+.51*pow(r,4.))*lift;
  tint*=1.-smoothstep(.06,.21,age);
  particle(surface,pos,${glslOklch(0.118, 0, 0)}+tint*.084,density,packedUntil,size,1.);
}`
