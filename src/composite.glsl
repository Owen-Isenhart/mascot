varying vec2 uv0;
uniform sampler2D surface, depthMap, feed, picture, labels, clean;
uniform mat4 toLocal;
uniform vec2 leftRing[16],rightRing[16],lipRing[16];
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
 if(hasPlate&&backdrop==0)return texture2D(clean,vec2(p.x,1.-p.y)).rgb;
 return vec3(.85,.837,.806)+.095*(.55-length((p-.5)*vec2(1.04,1.1)))+.034*(.5-p.y);
}
vec3 feature(vec3 base,vec2 pos,vec2 pin,vec4 source,float span,bool eye,vec2 ring[16]){
 vec2 d=pos-pin;
 if(!tracked){
 if(editing)return base;
 float s=eye?length(d/vec2(.039,.062)):max(abs(d.y+3.9*d.x*d.x)-.014,abs(d.x)-.096);
 float a=eye?1.-smoothstep(.92,1.06,s):1.-smoothstep(-.004,.005,s);
 return mix(base,vec3(.105,.06,.045),a);
 }
 float h=span*source.w/source.z;
 vec2 q=d/vec2(span,h);
 if(max(abs(q.x),abs(q.y))>=1.)return base;
 vec2 offset=q*source.zw;
 float c=cos(roll),s=sin(roll);
 vec2 samplePos=source.xy+mat2(c,s,-s,c)*offset/aspect;
 // Distance to the tracked feature boundary, including closed eyelids.
 vec2 point=samplePos*aspect;
 float nearest=1.;
 bool inside=false;
 vec2 prev=ring[15];
 for(int i=0;i<16;i++){
   vec2 edge=ring[i]-prev;
   vec2 delta=point-prev;
   vec2 residual=delta-edge*clamp(dot(delta,edge)/max(dot(edge,edge),1e-10),0.,1.);
   nearest=min(nearest,dot(residual,residual));
   if((prev.y>point.y)!=(ring[i].y>point.y)){
     if(delta.x<edge.x*delta.y/edge.y)inside=!inside;
   }
   prev=ring[i];
 }
 float edgeDistance=inside?0.:sqrt(nearest)/source.z;
 float rim=smoothstep(eye?.056:.018,(eye?.14:.066)+softness*.24,edgeDistance);
 float weight=(1.-rim)*(1.-smoothstep(.85,1.,max(abs(q.x),abs(q.y))));
 vec3 color=cameraAt(samplePos);
 color=mix(color,base*(.5+dot(color,vec3(.21,.72,.07))),rim*.85);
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
 vec3 m=hasMask?maskAt(p):vec3(0.);

 if(floating||!tracked){
 if(tracked&&backdrop==0&&hasPlate&&hasMask)bg=mix(raw,bg,smoothstep(.015,.32,m.r));
 }else{
 // Threshold body confidence after subtracting hair and face. This avoids
 // leaving an outline where the person and head mattes overlap.
 float headZone=1.-smoothstep(.94,1.38,rel.y);
 float body=smoothstep(.16,.83,max(0.,m.r-m.g*headZone));
 if(backdrop==0){
   bg=raw;
   if(hasPlate)bg=mix(raw,background(p),smoothstep(.035,.44,m.g)*headZone);
 }else bg=mix(bg,raw,body);
 if(rel.y>.38&&abs(rel.x)<.85){
   // Approximate ambient occlusion from the actual silhouette above the neck.
   vec2 st=vec2(p.x,1.-p.y);
   float contact=0.;
   vec3 bounce=vec3(0.);
   for(int i=1;i<=5;i++){
     float stepY=float(i)*.056*fit.z;
     vec4 tap=texture2D(surface,st+vec2(0.,stepY));
     float weight=(6.-float(i))/15.;
     contact+=tap.a*weight;
     bounce+=tap.rgb*weight;
   }
   float center=1.-smoothstep(.32,.83,abs(rel.x));
   // Preserve high frequency neck detail while transferring reflected color
   // from the overhanging mesh. Never darken the replacement backdrop.
   float occlusion=joinStrength*contact*center*body*smoothstep(.43,.86,rel.y);
   vec3 reflected=sqrt(max(vec3(0.),bounce/max(contact,.001)));
   bg=bg*(1.-.47*occlusion)+reflected*occlusion*m.b*.21;
 }
 }
 }
 vec3 rgb=bg;
 if((tracked||!live)&&obj.a>.001){
 float z=texture2D(depthMap,vec2(p.x,1.-p.y)).r;
 vec3 local=(toLocal*vec4(vec3(p.x,1.-p.y,z)*2.-1.,1.)).xyz;
 vec3 linear=obj.rgb/max(obj.a,.001); vec3 material=mix(12.92*linear,1.055*pow(linear,vec3(1./2.4))-.055,step(vec3(.0031308),linear));
 vec2 pos=vec2(local.x,-local.y);
 if(local.z>-.95){
 if(showEyes||editing){
 material=feature(material,pos,leftPin,eyesL,eyeSize,true,leftRing);
 material=feature(material,pos,rightPin,eyesR,eyeSize,true,rightRing);
 }
 if(showMouth||editing)material=feature(material,pos,mouthPin,lips,mouthSize,false,lipRing);
 }
 float alpha=obj.a;
 if(tracked&&!floating&&joinStrength>0.){
 // Feather onto skin only, with warm reflected light across the lower material.
 vec2 delta=vec2(.013,.024)*fit.z;
 float skin=hasMask?smoothstep(.08,.75,
 (maskAt(p).b*2.+maskAt(p+delta).b+maskAt(p-delta).b+
 maskAt(p+vec2(-delta.x,delta.y)).b+maskAt(p+vec2(delta.x,-delta.y)).b)/6.):0.;
 float center=1.-smoothstep(.25,.57,abs(rel.x));
 float seam=center*joinStrength*smoothstep(.54,.95,rel.y+.12*rel.x*rel.x);
 vec3 neck=cameraAt(vec2(p.x,fit.y+1.01*fit.z));
 material=mix(material,neck,.35*seam*skin);
 alpha*=1.-skin*seam;
 }
 rgb=mix(bg,material,alpha);
 }
 gl_FragColor=vec4(rgb,1.);
}
