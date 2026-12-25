export const NOISE = /* glsl */`
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
const mat3 RT=mat3(.80,.52,-.30,-.60,.69,-.40,0.,.50,.866);
float fbm(vec3 p){p=RT*p;float a=.5*vn(p);p=RT*p*2.1+3.;a+=.27*vn(p);p=RT*p*2.05+7.;return a+.15*vn(p);}
`;
// The sky is a photographed panorama, rotated so its sun sits where the scene needs it. A sharp 150-degree sector covers what the camera sees.
export const SKY = /* glsl */`
uniform vec3 uSun; uniform float uDusk,uSunU; uniform sampler2D uPano,uView;
vec3 hdr(vec3 c){c*=mix(.62,.60,uDusk);return c*1.05+pow(c*1.45,vec3(8.))*1.5;}
vec2 sph(vec3 d){float a=atan(d.x,-d.z)-atan(uSun.x,-uSun.z);a=mod(a+3.14159265,6.2831853)-3.14159265;return vec2(a,asin(clamp(d.y,0.,1.)));}
vec3 skyPano(vec3 d){vec2 a=sph(normalize(d));return hdr(textureLod(uPano,vec2(uSunU+a.x/6.2831853,clamp(a.y/1.5707963,.004,.996)),0.).rgb);}
vec3 skyView(vec3 d){vec2 a=sph(normalize(d));vec2 u=vec2(.5+a.x/2.6179939,a.y/.8726646);vec2 e=smoothstep(vec2(0.),vec2(.05),u)*smoothstep(vec2(1.),vec2(.93),u);
 return mix(skyPano(d),hdr(textureLod(uView,clamp(u,.002,.998),0.).rgb),e.x*smoothstep(1.,.93,u.y));}
`;
