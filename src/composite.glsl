varying vec2 uv0;
uniform sampler2D surface, depthMap, feed, picture, labels, clean;
uniform mat4 toLocal;
uniform vec4 eyesL, eyesR, lips;
uniform vec3 fit, fill;
uniform vec2 leftPin,rightPin,mouthPin, pictureScale;
uniform float roll,eyeSize,mouthSize,softness,joinStrength;
uniform bool tracked,live,hasMask,showEyes,showMouth,mirror,floating,hasPlate,editing;
uniform int backdrop;
const vec2 aspect=vec2(1.77777778,1.);
vec3 cameraAt(vec2 p){return texture2D(feed,vec2(p.x,1.-p.y)).rgb;}
vec3 maskAt(vec2 p){return texture2D(labels,p).rgb;}
vec3 background(vec2 p){
 if(backdrop==2)return texture2D(picture,(vec2(p.x,1.-p.y)-.5)*pictureScale+.5).rgb;
 if(backdrop==1)return fill;
 if(hasPlate)return texture2D(clean,vec2(p.x,1.-p.y)).rgb;
 return vec3(.85,.837,.806)+.095*(.55-length((p-.5)*vec2(1.04,1.1)))+.034*(.5-p.y);
}
vec3 feature(vec3 base,vec2 pos,vec2 pin,vec4 source,float span,bool eye){
 vec2 d=pos-pin;
 if(!tracked){
 if(editing)return base;
 float s=eye?length(d/vec2(.039,.062)):max(abs(d.y+3.9*d.x*d.x)-.014,abs(d.x)-.096);
 float a=eye?1.-smoothstep(.92,1.06,s):1.-smoothstep(-.004,.005,s);
 return mix(base,vec3(.105,.06,.045),a);
 }
 float h=span*source.w/source.z;
 vec2 q=d/vec2(span,h);
 float weight=1.-smoothstep(1.-softness,1.,length(q));
 vec2 offset=q*source.zw;
 float c=cos(roll),s=sin(roll);
 vec2 samplePos=source.xy+mat2(c,s,-s,c)*offset/aspect;
 vec3 color=cameraAt(samplePos);
 // Preserve the central iris and teeth, tint surrounding skin toward the material.
 float rim=smoothstep(.42,1.,length(q));
 color=mix(color,color*1.25*base,rim*.85);
 return mix(base,color,weight);
}
void main(){
 vec2 p=uv0;if(mirror)p.x=1.-p.x;
 vec4 obj=texture2D(surface,vec2(p.x,1.-p.y));
 vec3 bg=background(p);
 vec2 rel=(p-fit.xy)*aspect/fit.z;
 float shadow=exp(-pow(rel.x*1.85,2.)-pow((rel.y-1.19)*10.,2.));
 if(!live||(tracked&&floating))bg*=1.-.17*shadow;
 if(live){
 vec3 raw=cameraAt(p);
 vec3 m=hasMask?maskAt(p):vec3(1.,0.,0.);
 float person=smoothstep(.17,.84,m.r);
 if(floating||!tracked){
 if(backdrop==0&&hasPlate)bg=mix(raw,bg,smoothstep(.015,.32,m.r));
 }else{
 if(backdrop==0)bg=raw;
 else bg=mix(bg,raw,person);
 if(tracked){
 // Remove hair and face outside the mesh when a replacement background is available.
 float head=smoothstep(.23,.81,m.g)*(1.-smoothstep(.95,1.42,rel.y));
 if(backdrop!=0||hasPlate)bg=mix(bg,background(p),head);
 float contact=exp(-max(0.,rel.y-.72)*5.)*(1.-smoothstep(.28,.79,abs(rel.x)))*smoothstep(.5,.88,rel.y);
 bg*=1.-.46*joinStrength*contact;
 }
 }
 }
 vec3 rgb=bg;
 if((tracked||!live)&&obj.a>.001){
 float z=texture2D(depthMap,vec2(p.x,1.-p.y)).r;
 vec3 local=(toLocal*vec4(vec3(p.x,1.-p.y,z)*2.-1.,1.)).xyz;
 vec3 linear=obj.rgb/max(obj.a,.001); vec3 material=mix(12.92*linear,1.055*pow(linear,vec3(1./2.4))-.055,step(vec3(.0031308),linear));
 vec2 pos=vec2(local.x,-local.y);
 if(local.z>-.04){
 if(showEyes||editing){
 material=feature(material,pos,leftPin,eyesL,eyeSize,true);
 material=feature(material,pos,rightPin,eyesR,eyeSize,true);
 }
 if(showMouth||editing)material=feature(material,pos,mouthPin,lips,mouthSize,false);
 }
 float alpha=obj.a;
 if(tracked&&!floating&&joinStrength>0.){
 // Feather onto skin only, with warm reflected light across the lower material.
 float skin=hasMask?smoothstep(.06,.77,maskAt(p).b):0.;
 float center=1.-smoothstep(.25,.57,abs(rel.x));
 float seam=center*joinStrength*smoothstep(.56,1.03,rel.y);
 vec3 neck=cameraAt(fit.xy+vec2(0.,1.08*fit.z));
 material=mix(material,neck,.28*seam);
 alpha*=1.-skin*seam;
 }
 rgb=mix(bg,material,alpha);
 }
 gl_FragColor=vec4(rgb,1.);
}
