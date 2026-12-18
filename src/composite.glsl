// The only sampled images are the rendered scene, its depth, and an imported backdrop.
// No camera texture or dense tracking mask is available in this program.
varying vec2 uv0;
uniform sampler2D surface,depthMap,picture,bodyColor,bodyDepth;
uniform mat4 toLocal;
uniform vec3 fit,fill;
uniform vec2 leftPin,rightPin,mouthPin,pictureScale;
uniform float eyeSize,mouthSize,softness,joinStrength,gaze;
uniform vec4 expression,brows,emotion,articulation;
uniform vec2 detail;
uniform bool showBrows;
uniform bool humanoid,cutout,features,showEyes,showMouth,mirror,floating,editing;
uniform int backdrop;
const vec2 aspect=vec2(1.77777778,1.);
const vec3 ink=vec3(.095,.067,.069);

vec3 background(vec2 p){
 if(backdrop==2)return texture2D(picture,(vec2(p.x,1.-p.y)-.5)*pictureScale+.5).rgb;
 if(backdrop==1)return fill;
 return vec3(.85,.837,.806)+.095*(.55-length((p-.5)*vec2(1.04,1.1)))+.034*(.5-p.y);
}
float stroke(float d){
 float width=max(.001, fwidth(d)*.6+softness*.003);
 return 1.-smoothstep(-width,width,d);
}
vec3 eye(vec3 base,vec2 pos,vec2 pin,float lid,float side,vec2 brow){
 vec2 q=(pos-pin)/eyeSize;
 vec2 b=q;
 b.x*=side;
 b.y+=.64+.38*mix(brow.x,brow.y,clamp(b.x+.5,0.,1.))-.48*b.x*b.x;
 float eyebrow=length(vec2(max(abs(b.x)-.34,0.),b.y))-.054;
 if(showBrows)base=mix(base,ink,stroke(eyebrow*eyeSize));
 if(!showEyes)return base;
 float smile=side>0.?emotion.y:emotion.x;
 q.x-=.105*gaze;
 q.y-=detail.x*.14;
 q.y-=.65*q.x*q.x*(1.-lid);
 float h=mix(.04,.36,lid)*(1.-.19*smile);
 float d=length(vec2(max(abs(q.x)-.22*(1.-lid),0.),q.y*.235/h))-.235;
 vec3 iris=mix(ink,vec3(.23,.14,.085),smoothstep(.0,.36,q.y));
 float glint=length(q-vec2(-.065,-.125*lid))-.066*lid;
 iris=mix(iris,vec3(1.),.92*stroke(glint*eyeSize));
 return mix(base,iris,stroke(d*eyeSize));
}
vec3 mouth(vec3 base,vec2 pos){
 vec2 q=(pos-mouthPin)/mouthSize;
 float jaw=expression.z, roundness=articulation.x;
 q.x-=.21*articulation.y;
 float smile=mix(emotion.x,emotion.y,smoothstep(-.28,.28,q.x));
 float frown=mix(emotion.z,emotion.w,smoothstep(-.28,.28,q.x));
 float w=max(.17,.34+.14*expression.w+.1*smile-.18*roundness);
 float x=q.x/w;
 float bend=.035+.22*smile-.26*frown;
 float y=q.y+bend*(min(1.,x*x)-.32)-jaw*.086;
 float h=max(.026,.043+.35*jaw+.06*roundness-.032*articulation.z);
 float d=length(vec2(x,y/h))-1.;
 float tongue=stroke((length((vec2(q.x,y)-vec2(0.,h*1.03))/vec2(w*.8,h*.6))-1.)*.07)*smoothstep(.04,.4,jaw);
 float teeth=stroke((y+h*(.63-.27*articulation.w))*.3)*smoothstep(.08,.4,jaw+smile*.26)*(1.-roundness);
 vec3 inside=mix(mix(ink,vec3(.95,.4,.46),tongue),vec3(1.,.965,.925),teeth);
 return mix(base,inside,stroke(d*mouthSize*h));
}
void main(){
 vec2 p=uv0;if(mirror)p.x=1.-p.x;
 vec2 st=vec2(p.x,1.-p.y);
 vec4 obj=texture2D(surface,st);
 vec3 bg=background(p);
 vec2 rel=(p-fit.xy)*aspect/fit.z;
 if(floating)bg*=1.-.17*exp(-pow(rel.x*1.85,2.)-pow((rel.y-1.19)*10.,2.));
 float z=texture2D(depthMap,st).r;
 vec3 local=(toLocal*vec4(vec3(st,z)*2.-1.,1.)).xyz;
 if(humanoid&&floating&&local.y<-.68)obj=vec4(0.);
 vec3 linear=obj.rgb/max(obj.a,.001);
 vec3 material=mix(12.92*linear,1.055*pow(linear,vec3(1./2.4))-.055,step(vec3(.0031308),linear));
 vec2 pos=vec2(local.x,-local.y);
 if(features&&!editing&&local.z>-.95&&length(local)<1.8){
   if(showEyes||showBrows){
     material=eye(material,pos,leftPin,expression.x,-1.,brows.xy);
     material=eye(material,pos,rightPin,expression.y,1.,brows.zw);
   }
   if(showMouth)material=mouth(material,pos);
 }
 if(!floating&&!humanoid){
   float collar=smoothstep(.53,.97,rel.y)*(1.-smoothstep(.25,.74,abs(rel.x)));
   material*=1.-.48*joinStrength*collar*exp(-max(0.,rel.y-1.)*3.);
 }
 vec3 rgb=mix(bg,material,obj.a);
 float alpha=obj.a;
 if(!floating&&!humanoid){
   vec4 body=texture2D(bodyColor,st);
   vec3 color=body.rgb/max(body.a,.001);
   color=mix(12.92*color,1.055*pow(color,vec3(1./2.4))-.055,step(vec3(.0031308),color));
   float contact=smoothstep(.42,.88,rel.y)*exp(-max(rel.y-.92,0.)*4.)*(1.-smoothstep(.35,.99,abs(rel.x)));
   color*=1.-.45*joinStrength*contact;
   bool front=texture2D(bodyDepth,st).r<z;
   rgb=front?mix(rgb,color,body.a):mix(mix(bg,color,body.a),material,obj.a);
   alpha=alpha+body.a*(1.-alpha);
 }
 gl_FragColor=vec4(rgb,cutout?alpha:1.);
}
