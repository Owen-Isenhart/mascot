// The only sampled images are the rendered scene, its depth, and an imported backdrop.
// No camera texture or dense tracking mask is available in this program.
varying vec2 uv0;
uniform sampler2D surface,depthMap,picture;
uniform mat4 toLocal;
uniform vec3 fit,fill;
uniform vec2 leftPin,rightPin,mouthPin,pictureScale;
uniform float eyeSize,mouthSize,softness,joinStrength,gaze;
uniform vec4 expression;
uniform bool cutout,features,showEyes,showMouth,mirror,floating,editing;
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
vec3 eye(vec3 base,vec2 pos,vec2 pin,float lid){
 vec2 q=(pos-pin)/eyeSize;
 float h=mix(.048,.35,lid);
 float d=length(vec2(max(abs(q.x)-.21*(1.-lid),0.),q.y*.22/h))-.22;
 vec3 iris=mix(ink,vec3(1.),.88*stroke(length(q-vec2(-.065+.11*gaze,-.125*lid))-.063*lid));
 return mix(base,iris,stroke(d*eyeSize));
}
vec3 mouth(vec3 base,vec2 pos){
 vec2 q=(pos-mouthPin)/mouthSize;
 float jaw=expression.z;
 float width=.34+.115*expression.w;
 float curve=.09*(q.x*q.x/(width*width)-.35);
 float y=q.y+curve*(1.-jaw);
 float h=.041+.38*jaw;
 float d=length(vec2(q.x/width,y/h))-1.;
 float tongue=stroke((length((q-vec2(0.,h*1.04))/vec2(width*.78,h*.58))-1.)*.1)*jaw;
 return mix(base,mix(ink,vec3(.92,.38,.4),tongue),stroke(d*mouthSize*h));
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
 vec3 linear=obj.rgb/max(obj.a,.001);
 vec3 material=mix(12.92*linear,1.055*pow(linear,vec3(1./2.4))-.055,step(vec3(.0031308),linear));
 vec2 pos=vec2(local.x,-local.y);
 if(features&&!editing&&local.z>-.95&&length(local)<1.8){
   if(showEyes){
     material=eye(material,pos,leftPin,expression.x);
     material=eye(material,pos,rightPin,expression.y);
   }
   if(showMouth)material=mouth(material,pos);
 }
 if(!floating){
   float collar=smoothstep(.53,.97,rel.y)*(1.-smoothstep(.25,.74,abs(rel.x)));
   material*=1.-.48*joinStrength*collar*exp(-max(0.,rel.y-1.)*3.);
 }
 gl_FragColor=vec4(mix(bg,material,obj.a),cutout?obj.a:1.);
}
