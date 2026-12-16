import * as T from 'three'
import {random} from './flight.js'

// The field is generated at a fixed seed, so the sky doesn't shimmer with
// motion. Expensive atmosphere and dust are drawn once per system or resize.
export const systems = [
  ['UMBRA', '暗黒宙域',0xbedcff,0x5179af],
  ['VESPER', '紫紺星雲',0xff9dc8,0x7655fc],
  ['SOLIS', '琥珀の巨星',0xffca71,0xde4926],
  ['NEREID', '碧の星海',0x5fffe4,0x168aee],
  ['CINDER', '紅蓮星雲',0xff7c47,0xce1744],
  ['GLACIES', '氷晶の環',0xb1ebff,0x547dfa],
  ['ELYSIUM', '黎明の銀河',0xffd0c0,0x9472ed]
]
export const systemIndex=s=>s===0?0:1+(s-1)%(systems.length-1)
const shader=`
varying vec2 v;
uniform vec2 res;
uniform float mode;
uniform sampler2D noiseMap;
uniform vec3 tint, veil;
float n(vec2 p){
  vec2 i=floor(p),a=fract(p);
  return texture2D(noiseMap,(i+a*a*(3.-2.*a)+.5)/256.).r;
}
float fb(vec2 uv) {
  float s=0., amp=.52;
  for(int i=0;i<7;i++){
    s+=amp*n(uv);
    uv=mat2(1.61,1.27,-1.27,1.61)*uv+7.85; amp*=.5;
  }
  return s;
}
float hash(vec2 p) {
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
vec3 stars(vec2 uv,float spacing,float seed){
  vec2 p=uv/spacing+seed;
  vec2 cell=floor(p);
  vec2 q=fract(p)-.5;
  float j=hash(cell),k=hash(cell+6.91),l=hash(cell-23.18);
  q-=vec2(k-.5,l-.5)*.8;
  float r=length(q)*spacing;
  float b=pow(j,12.);
  vec3 c=mix(vec3(.55,.73,1.),vec3(1.,.92,.8),k);
  float size=.36+.55*pow(j,24.);
  return (exp(-r*r/(size*size))*1.6+exp(-r*1.12)*.44)*b*c;
}
void main(){
  float ratio=res.x/res.y;
  bool mobile=ratio<.94;
  vec2 uv=(v-.5)*vec2(ratio,1.);
  vec2 p=uv*3.8+vec2(2.35+.86*mode,8.5+.56*mode);
  vec3 sky=vec3(.007,.011,.023);
  vec3 star=stars(v*res,7.,.3)+stars(v*res,18.,3.7)*1.3+stars(v*res,35.,9.4)*1.58;
  if(mode!=0.){
    float gas=fb(p+1.)-.5;
    vec2 d=vec2(gas,fb(p-1.)-.5);
    float clouds=fb(p*.94+2.24*d);
    float dust=fb(uv*21.+8.*d)-.37;
    float band=exp(-abs(uv.y-uv.x*.54-.14+d.x*.72)*4.45);
    vec3 fog=mix(veil,tint,smoothstep(.31,.8,clouds));
    float f=pow(max(0.,clouds-.11),2.)*band*(.6+dust*1.4);
    sky+=veil*.036+fog*(.16+band*.89)*f*1.82+veil*max(0.,gas+.25)*.095;
    star*=.76+band*.54;
    if(mode<0.)sky*=.71;
  }
  sky+=star;
  if(mode<0. || mode==2. || mode==3. || mode==5. || mode==6.) {
    bool title=mode<0.;
    vec2 centre=title ? (mobile?vec2(.30,-.10):vec2(.44*ratio,-.695)) :
      vec2((mode==3.?-.34:.31)*ratio,.236);
    float rad=title?(mobile?.52:1.033):(mode==2.?.259:mode==5.?.23:.14);
    vec2 delta=uv-centre;
    float r=length(delta);
    float h=r-rad;
    vec2 sunDir=normalize(title?(mobile?vec2(-.67,.74):vec2(-.38,.927)):vec2(-.85,.56));
    vec2 sun=centre+rad*sunDir;
    float face=clamp(dot(delta/r,sunDir),0.,1.);
    float sd=length(uv-sun);
    vec3 halo=title?vec3(.158,.585,1.):tint;
    vec3 lit=mix(halo,vec3(1.),.66);
    sky+=halo*(.026*exp(-abs(h)*6.)+.34*exp(-abs(h)*34.)+.45*exp(-abs(h)*157.))*(.12+pow(face,6.));
    if (h<.0){
      vec2 coord=delta/rad;
      float z=sqrt(max(0.,1.-dot(coord,coord)));
      vec3 norm=vec3(coord,z);
      float day=max(0.,dot(norm,normalize(vec3(sunDir,title?-2.08:-.24))));
      vec2 atlas=vec2(atan(norm.x,z),asin(norm.y)) * 4.2;
      float gas=fb(atlas*.65+7.);
      float storm=fb(atlas*4.+gas*7.4);
      float detail=fb(atlas*17.+storm*3.6);
      float land=smoothstep(.46,.59,storm*.72+detail*.28+gas*.19);
      float a=pow(1.-z,3.);
      vec3 surface=mix(vec3(.021,.045,.09),halo,gas*.39+land*.19);
      if(mode==2. || mode==5.){
        float stripe=fb(vec2(atlas.x*.43,atlas.y*5.2+gas*2.4));
        surface=mix(veil*.37,lit,stripe*stripe*1.78);
      }
      sky=vec3(.006,.012,.026)+surface*(.028+.084*storm+day*1.04)
        +vec3(.72,.81,.98)*day*(land*.21+pow(storm,3.)*.48)
        +a*(.072+day*.54)*halo;
      sky+=halo*(exp(h*129.)*.44+exp(h*43.)*.13)*(.16+face);
      if(title){
        float city=pow(max(0.,n(atlas*90.)-.78),1.12)*smoothstep(.52,.69,gas)*smoothstep(.68,.92,n(atlas*9.));
        sky+=vec3(1.,.64,.31)*city*2.;
      }
    }
    if(mode==5.){
      vec2 q=mat2(.951,-.309,.309,.951)*delta;
      float d=length(q*vec2(1.,5.))/rad;
      if(d>1.27 && d<2.23 && (q.y<0. || h>0.))
        sky+=lit*(.16+.38*n(vec2(d*108.,3.)))*(1.-smoothstep(1.81,2.23,d))*smoothstep(1.29,1.39,d);
    }
    sky+=lit*exp(-abs(h)*813.)*(.07+pow(face,7.)*.7);
    if(title){
      vec2 ray=uv-sun;
      sky+=vec3(.31,.59,1.)*(.24*exp(-sd*5.4)+.3*exp(-sd*17.)+.69*exp(-sd*46.));
      sky+=vec3(.88,.96,1.)*(1.4*exp(-sd*115.)+.25*exp(-abs(ray.y)*630.-abs(ray.x)*4.));
    }
  }
  if(mode<0.)sky*=mix(.32,1.,mobile?.95:smoothstep(.0,.58,v.x));
  sky*=1.-.51*pow(length(v-.5)*1.32,2.7);
  sky+=(hash(v*res)-.5)*.012;
  if(mode==0.)sky=pow(max(sky,vec3(0.)),vec3(1.82));
  else if(mode>0.)sky=pow(max(sky,vec3(0.)),vec3(1.26));
  gl_FragColor=vec4(sky,1.);
}`

const rgb=hex=>new T.Color(hex).convertLinearToSRGB()
export function makeSky(renderer){
  const rng=random(4314), noise=new T.DataTexture(Uint8Array.from({length:256*256},()=>rng()*256),256,256,T.RedFormat)
  noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.magFilter=noise.minFilter=T.LinearFilter;noise.needsUpdate=true
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const uniforms={res:{value:new T.Vector2()},mode:{value:-1},noiseMap:{value:noise},tint:{value:rgb(0x8bdfff)},veil:{value:rgb(0x2666ad)}}
  scene.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:shader
  })))
  const target=new T.WebGLRenderTarget(1,1,{depthBuffer:false})
  target.texture.colorSpace=T.SRGBColorSpace
  let previous=''
  return (mode,w,h)=>{
    const key=mode+'-'+w+'-'+h
    if(key===previous) return target.texture
    previous=key
    const scale=Math.min(1.7, 1980/Math.max(w,h), window.devicePixelRatio||1)
    target.setSize(Math.round(w*scale),Math.round(h*scale))
    uniforms.res.value.set(target.width,target.height)
    uniforms.mode.value=mode
    uniforms.tint.value=rgb(mode<0?0x89cfff:systems[mode][2])
    uniforms.veil.value=rgb(mode<0?0x3161a0:systems[mode][3])
    renderer.setRenderTarget(target);renderer.render(scene,cam);renderer.setRenderTarget(null)
    return target.texture
  }
}
