// Shader sources. The maths is ported from reference/motion.py; comments name the matching part.
// Every colour arrives through a palette texture filled from color.js, as OKLab.
export const MAX_DROPS = 16;
export const MAX_LAYERS = 8;
export const MAX_RIPPLES = 8;
export const PALETTE_W = 64;
export const PALETTE_ROWS = 16;
export const U_MAX = 1.28;

const COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
#define TAU 6.28318530718
uniform float uTime;      // seconds, drives grain lives
uniform float uFlow;      // seconds, runs faster when the playing is busy
uniform vec2 uView;       // drawing buffer size, px
uniform vec2 uOrigin;     // centre of the drawing, px from top left
uniform float uScale;     // px per stage unit
uniform float uGrain;     // grain radius, px
uniform float uGain;      // brightness that keeps the look the same for any grain count
uniform sampler2D uPalette;
flat out vec3 vColor;
flat out float vRadius;

uvec3 pcg(uvec3 v){
  v = v*1664525u + 1013904223u;
  v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
  v ^= v >> 16u;
  v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y;
  return v;
}
vec3 rnd(uint a, uint b, uint c){ return vec3(pcg(uvec3(a,b,c)) >> 8u) / 16777216.0; }
vec2 gauss(vec2 h){ return sqrt(-2.0*log(max(h.x,1e-6))) * vec2(cos(TAU*h.y), sin(TAU*h.y)); }
vec3 palette(float x, int row){
  float f = clamp(x,0.0,1.0)*float(${PALETTE_W - 1});
  int i = int(f);
  return mix(texelFetch(uPalette, ivec2(i,row), 0).rgb,
             texelFetch(uPalette, ivec2(min(i+1,${PALETTE_W - 1}),row), 0).rgb, fract(f));
}
vec3 labToRgb(vec3 o){
  float l=o.x+.3963377774*o.y+.2158037573*o.z, m=o.x-.1055613458*o.y-.0638541728*o.z, s=o.x-.0894841775*o.y-1.291485548*o.z;
  l=l*l*l; m=m*m*m; s=s*s*s;
  vec3 r = clamp(vec3(4.0767416621*l-3.3077115913*m+.2309699292*s,
                     -1.2684380046*l+2.6097574011*m-.3413193965*s,
                     -.0041960863*l-.7034186147*m+1.707614701*s), 0.0, 1.0);
  return mix(1.055*pow(r,vec3(1.0/2.4))-.055, 12.92*r, vec3(lessThanEqual(r,vec3(.0031308))));
}
// flow(): the slow swirling current every grain drifts along
vec2 flow(vec2 p, float t){
  vec2 a = p/70.0;
  return vec2(sin(a.y*1.7+t*1.3)+.7*sin(a.y*3.1-a.x*1.9-t*2.1)+.4*sin(a.x*5.0+t*3.0),
              sin(a.x*1.9-t*1.5)+.7*sin(a.x*3.3+a.y*1.6+t*1.9)+.4*sin(a.y*5.3-t*2.7));
}
void hide(){ gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 1.0; vColor = vec3(0.0); vRadius = 1.0; }
void place(vec2 stage, vec3 rgb, float alpha){
  vec2 px = uOrigin + stage*uScale;
  gl_Position = vec4(px.x/uView.x*2.0-1.0, 1.0-px.y/uView.y*2.0, 0.0, 1.0);
  gl_PointSize = uGrain*2.0;
  vRadius = uGrain;
  vColor = rgb*alpha*uGain*(uScale*uScale)/(uGrain*uGrain);
}
`;

export const POOL_VS = COMMON + `
uniform float uW[10];        // one weight per spike count, 3..12
uniform float uPresence;     // 0 at rest, 1 while something is played
uniform float uEnergy;
uniform float uRadius;       // stage units
uniform float uRings;
uniform float uPhase;
uniform float uSway;
uniform float uDim;
uniform float uSat;
uniform float uReveal;       // radius the opening rings have reached
uniform float uMotion;       // 1, or less with prefers-reduced-motion
uniform float uActivity;
uniform int uDropCount;
uniform vec4 uDropA[${MAX_DROPS}];   // x, y, age, strength
uniform vec4 uDropB[${MAX_DROPS}];   // rings per unit, speed, decay, width
uniform int uLayerCount;
uniform vec4 uLayer[${MAX_LAYERS}];  // palette row, progress, delay per radius, softness

void main(){
  uint id = uint(gl_VertexID);
  vec3 h0 = rnd(id, 0u, 11u);
  float life = mix(.55, 1.7, h0.x);
  float cyc = uTime/life + h0.y*7.0;
  uint k = uint(floor(cyc));
  float f = fract(cyc);
  vec3 h1 = rnd(id, k, 1u), h2 = rnd(id, k, 2u), h3 = rnd(id, k, 3u), h4 = rnd(id, k, 4u);
  float th = h1.x*TAU, u = ${U_MAX}*sqrt(h1.y), rid = h1.z;

  // cheap early exit for grains beyond the opening front
  float rev = 1.0 - smoothstep(uReveal-.22, uReveal, u);
  if (rev <= 0.0) { hide(); return; }

  vec2 g1 = gauss(h2.xy), g2 = gauss(h3.xy);
  float t = uFlow;
  float TH = th + .05*sin(t*.9+h4.x*TAU) + .03*sin(u*9.0-t*1.3);
  float U = u*(1.0 + .022*sin(t*1.7+h4.y*TAU) + .012*sin(t*3.1+h4.z*TAU));

  // rounded spikes: whole counts added together by weight, never a fractional count
  float A = .24 + .46*uEnergy, bump = 0.0, valley = 0.0;
  for (int i=0;i<10;i++){
    if (uW[i] < .002) continue;
    float n = float(i+3), rot = i==1 ? -TAU/8.0 : -TAU/4.0;
    float sp = pow(max(.5+.5*cos(n*(TH-rot+uSway)),0.0), 1.2);
    bump += uW[i]*(sp-.44);
    valley += uW[i]*(1.0-sp);
  }
  float sc = 1.0 + A*pow(clamp(U,0.0,1.3),1.6)*bump;
  float val = clamp(1.0 - clamp((U-.35)/.65,0.0,1.0)*valley*.93, 0.0, 1.0);
  vec2 p = U*sc*vec2(cos(TH), sin(TH));

  // rings, bent by slow warps so they are never perfect
  float wa = (.22+.2*uEnergy)*mix(.6,1.0,uMotion);
  float warp = .38*sin(3.0*TH+t*.9+U*3.0)*smoothstep(0.0,.25,U) + wa*sin(4.0*p.x-t) + wa*sin(4.5*p.y+t*.8);
  float w = cos(TAU*uRings*pow(U,.92) - uPhase + warp)*(1.0-.3*clamp(U,0.0,1.0));

  // droplets: one soft travelling wave each
  vec2 push = vec2(0.0); float glow = 0.0;
  for (int i=0;i<uDropCount;i++){
    vec4 a = uDropA[i], b = uDropB[i];
    vec2 q = p - a.xy; float d = length(q), fr = a.z*b.y, x = (d-fr)/(b.w+.30*a.z);
    float env = a.w*exp(-x*x)*exp(-a.z*b.z)*(1.0-exp(-a.z*11.0));
    float wv = cos(TAU*b.x*(d-fr))*env;
    w += wv;
    push += q/(d+.12)*wv*.035;
    glow += a.w*exp(-d*d/(.035+a.z*.30))*exp(-a.z*3.2)*(1.0-exp(-a.z*30.0));
  }
  w *= .45+.55*val;
  float c = 1.0/(1.0+exp(-(1.75+.55*uEnergy)*w));

  // wide feather, and no bunching where rings squeeze together
  float fe = clamp((u-.62)/.62,0.0,1.0), edge = pow(max(1.0-fe*fe*(3.0-2.0*fe),0.0),1.5);
  float se = sqrt(edge), dens = min(sc,1.25); dens = .35+.65*dens*dens/1.56;
  float keep = (.07+.93*pow(c,1.5))*se*rev*dens*(1.0+.5*glow);
  float on = smoothstep(rid-.03, rid+.03, keep);
  float alpha = .30*uDim*(.45+.75*c)*se*mix(.4,1.6,h2.z)*rev*pow(val,1.3)*(1.0+.9*glow);
  alpha *= on*1.35*pow(sin(f*3.14159265),.7);
  if (alpha < .004) { hide(); return; }

  // colour: gradients spread out from the centre and lie on top of each other
  float cu = clamp((u + g2.x*.085)/${U_MAX}, 0.0, 1.0);
  vec3 lab = palette(cu, int(uLayer[0].x));
  for (int i=1;i<uLayerCount;i++){
    float m = smoothstep(0.0, uLayer[i].w, uLayer[i].y - (u+g2.y*.05)*uLayer[i].z);
    if (m > 0.0) lab = mix(lab, palette(cu, int(uLayer[i].x)), m);
  }
  float ha = (h3.z-.5)*.26, ch = cos(ha), sh = sin(ha);
  lab.yz = mat2(ch,sh,-sh,ch)*lab.yz*uSat;
  lab.x = clamp(lab.x + g2.x*.055 + .1*(c-.5) + .05*glow, .2, .95);

  // drift, fuzz, and about one grain in ten straying
  vec2 s = (p+push)*uRadius;
  float jj = .8 + 5.0*fe*fe + 2.2*(1.0-val);
  if (h4.x < .10) jj += -log(max(h4.y,1e-4))*uRadius*.035;
  float dr = (f-.35)*9.0*(.8+.7*uActivity);
  s += g1*jj + flow(s, t)*(1.4+dr*.32)*mix(.5,1.0,uMotion);
  place(s, labToRgb(lab), alpha);
}`;

// Live + ripples() + the sink, for the logo, prompts and chord names. Positions are in the text's own units.
export const TEXT_VS = COMMON + `
uniform sampler2D uPoints;   // sampled points inside the letters
uniform int uPointCount;
uniform float uSize;         // font size the sampling used
uniform vec2 uSpan;          // left and right edge of the text
uniform float uScatter;
uniform float uFade;
uniform vec3 uGather;        // age, delay spread, duration
uniform float uGatherFar;
uniform vec4 uBlow;          // age (below 0: not yet), spread over the width, duration, distance
uniform vec2 uSink;          // age (below 0: not yet), duration
uniform vec4 uRipples[${MAX_RIPPLES}]; // x, y, age, strength
uniform int uRippleCount;
uniform vec2 uRippleShape;   // wavelength, amplitude
uniform vec4 uShimmer;       // lightness amount, waves over the width, speed, lift by ripples
uniform vec2 uWave;          // bob height, brightness change
uniform float uBase;         // added lightness
uniform float uNoise;        // lightness noise
uniform float uSpread;       // how much of the palette the text uses
uniform int uRow;
uniform float uMotion;

void main(){
  uint id = uint(gl_VertexID);
  vec3 h0 = rnd(id, 0u, 21u), h5 = rnd(id, 0u, 22u), h6 = rnd(id, 0u, 23u);
  float life = mix(.55,1.7,h0.x), cyc = uTime/life + h0.y*7.0, f = fract(cyc);
  uint k = uint(floor(cyc));
  vec3 h1 = rnd(id, k, 4u), h2 = rnd(id, k, 5u);
  int i = min(int(h1.x*float(uPointCount)), uPointCount-1);
  vec2 P = texelFetch(uPoints, ivec2(i & 127, i >> 7), 0).xy + h1.yz;
  float ang = h2.x*TAU, al = -log(max(h0.z,1e-4)), dl = h5.x, nz = gauss(h5.yz).x;

  // scatter: a tight fuzz, and one grain in ten strays well outside the letter
  float e = -log(max(h2.y,1e-4))*uSize*.016 + (h2.z < .10 ? -log(max(h6.x,1e-4))*uSize*.07 : 0.0);
  float g = uSize/230.0, dr = (f-.35)*9.0*g;
  P += vec2(cos(ang+f*2.0), sin(ang+f*2.0))*e*uScatter + flow(P, uTime)*(2.2*g+dr*.5)*mix(.5,1.0,uMotion);
  float a = pow(sin(f*3.14159265),.7)*al;

  // soft wide ripples crossing the letters
  float h = 0.0; vec2 o = vec2(0.0);
  for (int r=0;r<uRippleCount;r++){
    vec4 s = uRipples[r]; vec2 q = P-s.xy; float d = length(q)+1.0, x = d-s.z*120.0*g, w0 = x/((70.0+s.z*60.0)*max(g,.5));
    float w = s.w*sin(x/uRippleShape.x)*exp(-w0*w0)*exp(-s.z*.55)*(1.0-exp(-s.z*9.0));
    h += w; o += q/d*w;
  }
  P += o*uRippleShape.y*uMotion;
  float p = (P.x-uSpan.x)/(uSpan.y-uSpan.x), hc = clamp(h,-1.0,1.0);

  // gather from loose grains
  float gt = smoothstep(0.0,1.0,(uGather.x-dl*uGather.y)/uGather.z), kk = (1.0-gt)*(1.0-gt);
  float far = -log(max(h6.y*h6.z,1e-5))*uGatherFar, dir = h6.x*TAU + 1.5*kk;
  P += kk*far*vec2(cos(dir), sin(dir))*mix(.3,1.0,uMotion);
  a *= pow(gt,1.5);

  // blow away, starting at the right
  if (uBlow.x >= 0.0){
    float q = clamp((uBlow.x-(1.0-clamp(p,0.0,1.0))*uBlow.y-dl*.2)/uBlow.z, 0.0, 1.0), q4 = pow(q,1.4);
    P += vec2(q4*uBlow.w*life, -q4*uBlow.w*.36*al + q*uBlow.w*.09*sin(P.x/40.0))*mix(.4,1.0,uMotion);
    a *= pow(1.0-q,1.3);
  }
  float wave = sin(p*11.0-uTime*3.2);
  P.y += wave*uWave.x*uMotion;
  a *= (1.0+.35*hc)*(1.0+uWave.y*wave);

  // sink: twisting, shrinking and darkening, the middle first
  if (uSink.x >= 0.0){
    float d = length(P), q = clamp((uSink.x-.12-d/1500.0-dl*.25)/uSink.y, 0.0, 1.0);
    if (uMotion < 1.0) a *= 1.0-smoothstep(0.0,.7,q);
    else {
      float s = 1.0/(1.0+9.0*pow(q,2.6)), t = .6*pow(q,1.5) + .10*sin(d/40.0-uSink.x*2.5)*smoothstep(0.0,.4,q);
      P = mat2(cos(t),sin(t),-sin(t),cos(t))*P*s;
      a *= pow(s,2.3)*(1.0-smoothstep(.8,1.0,q));
    }
  }
  a *= uFade;
  if (a < .006) { hide(); return; }
  vec3 lab = palette(p*uSpread + nz*.05, uRow);
  lab.x = clamp(lab.x + uBase + uShimmer.x*sin(p*uShimmer.y-uTime*uShimmer.z) + uShimmer.w*hc + nz*uNoise, .15, .97);
  place(P, labToRgb(lab), a);
}`;

export const GRAIN_FS = `#version 300 es
precision highp float;
flat in vec3 vColor; flat in float vRadius;
out vec4 o;
void main(){
  // a tent the size of the grain: the same as bilinear splatting in the reference
  vec2 d = max(1.0 - abs(gl_PointCoord-.5)*2.0, 0.0);
  o = vec4(vColor*d.x*d.y, 1.0);
}`;

export const SCREEN_VS = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv = p; gl_Position = vec4(p*2.0-1.0,0.0,1.0); }`;

// tone2(): brightness compressed along the grain's own hue, plus a wide faint bloom
const TONE = `vec3 tone(vec3 a){ float pk = max(a.r,max(a.g,a.b))+1e-6; return a/pk*(1.0-exp(-pk*1.5)); }`;

export const DOWN_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uTone;
${TONE}
vec3 g(vec2 d){ vec3 c = texture(uSrc, vUv+d*uTexel).rgb; return uTone > .5 ? tone(c) : c; }
void main(){ o = vec4((g(vec2(-1.0))+g(vec2(1.0,-1.0))+g(vec2(-1.0,1.0))+g(vec2(1.0)))*.25, 1.0); }`;

export const BLUR_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uDir; uniform float uSigma;
void main(){ vec3 s = vec3(0.0); float n = 0.0;
  for (int i=-10;i<=10;i++){ float x = float(i)*.25; float w = exp(-.5*x*x); s += texture(uSrc, vUv+uDir*x*uSigma).rgb*w; n += w; }
  o = vec4(s/n, 1.0); }`;

export const FINAL_FS = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uSrc, uBloom; uniform float uSeed;
${TONE}
float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec3 c = vec3(.027,.027,.031) + tone(texture(uSrc, vUv).rgb)*.97 + texture(uBloom, vUv).rgb*.22;
  c += (h(gl_FragCoord.xy+uSeed) + h(gl_FragCoord.xy+uSeed+71.7) - 1.0)*(1.2/255.0); // moving dither hides banding in the dark
  o = vec4(c, 1.0);
}`;
