export const NOISE = /* glsl */`
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
const mat3 RT=mat3(.80,.52,-.30,-.60,.69,-.40,0.,.50,.866);
float fbm(vec3 p){p=RT*p;float a=.5*vn(p);p=RT*p*2.1+3.;a+=.27*vn(p);p=RT*p*2.05+7.;return a+.15*vn(p);}
`;
export const SKY = /* glsl */`
uniform vec3 uSun; uniform float uDusk;
vec3 sky(vec3 d){
 float y=max(d.y,0.); float s=max(dot(d,normalize(uSun)),0.);
 vec3 hor=mix(vec3(.80,.86,.84),vec3(.95,.48,.20),uDusk), zen=mix(vec3(.10,.31,.42),vec3(.05,.11,.22),uDusk);
 vec3 c=mix(hor,zen,pow(y,.45)); c+=mix(vec3(1.,.9,.7),vec3(1.,.5,.18),uDusk)*(pow(s,900.)*8.+pow(s,24.)*mix(.35,.5,uDusk)); c*=mix(1.,.42,uDusk);
 return c;}
`;
