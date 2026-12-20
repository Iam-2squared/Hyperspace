import * as T from 'three'
import {random} from './flight.js'
import {flare} from './ship.js'
import {worlds,sub,unit} from './universe.js'

// Noise sampled in three dimensions, so coastlines and clouds wrap around
// both poles. A pair of channels holds adjacent Z slices.
const noise=`
uniform sampler2D field;
float n(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  vec2 uv=i.xy+vec2(37.,17.)*i.z+f.xy;
  vec2 xy=texture2D(field,(uv+.5)/256.).rg;
  return mix(xy.r,xy.g,f.z);
}
float fb(vec3 p){
  float s=0.,amp=.51;
  for(int i=0;i<7;i++){
    s+=amp*n(p);p=p.yzx*2.07+vec3(21.3,8.6,17.4);amp*=.495;
  }
  return s;
}
`
function randomMap(){
  const rng=random(727),a=new Uint8Array(256*256*4)
  for(let i=0;i<a.length;i+=4)a[i]=rng()*256
  for(let y=0;y<256;y++)for(let x=0;x<256;x++)a[4*(y*256+x)+1]=a[4*(((y+17)%256)*256+(x+37)%256)]
  const tex=new T.DataTexture(a,256,256)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true
  return tex
}
const galaxy=`
varying vec2 v;
`+noise+`
void main(){
  float t=v.x*6.283185-1.5707963,p=(v.y-.5)*3.141593;
  vec3 q=vec3(cos(p)*cos(t),sin(p),cos(p)*sin(t));
  vec3 axis=normalize(vec3(-.46,.97,.14));
  float a=dot(q,axis);
  vec3 f=q*3.32+vec3(12.,3.,4.);
  vec3 d=vec3(fb(f+4.5),fb(f*1.4),fb(f*2.+2.))-.50;
  float gas=fb(f*1.7+2.25*d+2.);
  float dust=fb(f*7.+3.6*d);
  float r=abs(a+sin(6.*q.x)*.055+.43*d.x);
  float band=exp(-r*5.2),core=exp(-r*18.);
  float shape=pow(max(0.,gas*.82+dust*.55-.33),2.);
  vec3 hue=mix(vec3(.125,.28,.54),vec3(.48,.22,.39),smoothstep(.2,.78,fb(f*.57-7.)));
  hue=mix(hue,vec3(.60,.55,.52),core*.74);
  vec3 sky=vec3(.006,.012,.032)+vec3(.011,.019,.037)*gas;
  sky+=1.54*hue*(shape*(.29+band*1.33+core*.91)+band*.064)*(.62+1.05*d.y);
  sky+=vec3(.12,.29,.66)*max(0.,d.z)*(.18+band)*(.8+dust);
  sky*=1.-smoothstep(.45,.80,fb(f*3.2+9.*d-1.))*.50;
  gl_FragColor=vec4(sky,1.);
}`
// Cache interstellar dust once. Sharp stars remain separate point sources.
export function starfield(renderer,sky,glow){
  const field=randomMap()
  const s=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const mat=new T.ShaderMaterial({uniforms:{field:{value:field}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:galaxy})
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat)
  s.add(quad)
  const tex=new T.WebGLRenderTarget(2048,1024,{depthBuffer:false})
  tex.texture.wrapS=T.RepeatWrapping
  renderer.setRenderTarget(tex);renderer.render(s,cam);renderer.setRenderTarget(null)
  mat.dispose();quad.geometry.dispose()
  sky.add(new T.Mesh(new T.SphereGeometry(4900,72,44),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{dust:{value:tex.texture}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;uniform sampler2D dust;void main(){gl_FragColor=vec4(texture2D(dust,v).rgb,1.);}'
  })))
  const r=random(9436),positions=[],colors=[],sizes=[]
  for(let i=0;i<30600;i++){
    const theta=r()*Math.PI*2,b=r()*2-1,h=Math.sqrt(1-b*b)
    const vector=new T.Vector3(h*Math.cos(theta),b,h*Math.sin(theta))
    if(i>21000){
      vector.y=vector.x*.47-vector.z*.14+(r()+r()-1)*.32
      vector.normalize()
    }
    const key=r(),intensity=.18+.79*key**4,tint=r()
    positions.push(...vector.multiplyScalar(2700).toArray())
    colors.push((.64+.4*tint)*intensity,(.84+.13*tint)*intensity,(1.18-.37*tint)*intensity)
    sizes.push(.68+key*key*.87+key**32*1.95)
    if(key>.9988){
      const {x,y,z}=vector
      flare(sky,glow,x,y,z,38+r()*57,tint<.6?0x648dff:0xffcb87,.34)
    }
  }
  const geo=new T.BufferGeometry()
  for(const [name,array,size] of [['position',positions,3],['color',colors,3],['diameter',sizes,1]])
    geo.setAttribute(name,new T.Float32BufferAttribute(array,size))
  const scale={value:1}
  sky.add(new T.Points(geo,new T.ShaderMaterial({
    uniforms:{scale},transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:`attribute vec3 color;attribute float diameter;uniform float scale;varying vec3 c;
      void main(){c=color;gl_PointSize=max(1.,diameter*scale);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 c;void main(){vec2 d=gl_PointCoord-.5; gl_FragColor=vec4(c,exp(-dot(d,d)*10.));}`
  })))
  return {field,scale}
}

const planetVertex=`
varying vec3 local,normalW,viewRay;
void main(){
  local=position;normalW=normalize(mat3(modelMatrix)*normal);
  vec4 world=modelMatrix*vec4(position,1.);
  viewRay=cameraPosition-world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`
const ringNoise=`
float belt(float x){
  float edge=smoothstep(1.28,1.41,x)*(1.-smoothstep(2.21,2.44,x));
  float strip=.35+.34*n(vec3(x*64.,6.,8.))+.16*n(vec3(x*337.,2.,10.))+.12*sin(x*468.);
  strip*=1.-smoothstep(1.65,1.68,x)*.45;
  strip*=1.-.93*(smoothstep(1.91,1.918,x)-smoothstep(1.95,1.961,x));
  strip*=1.-.74*(smoothstep(2.14,2.147,x)-smoothstep(2.15,2.157,x));
  return edge*strip;
}`
const surfaceShader=noise+ringNoise+`
varying vec3 local,normalW,viewRay;
uniform vec3 sun,base,ice,ringN;
uniform float seed,kind;
uniform bool hasRing;
void main(){
  vec3 N=normalize(normalW),V=normalize(viewRay);
  float cosA=max(dot(N,V),0.),fres=pow(1.-cosA,3.);
  vec3 p=normalize(local);
  vec3 f=p*3.4+vec3(2.,seed,7.);
  float a=fb(f),g=fb(f*2.5+a*3.),d=fb(f*16.+g*2.5);
  float mu=dot(N,sun);
  float day=smoothstep(-.095,.62,mu);
  float light=.094+.945*pow(max(mu+.059,0.),.56);
  float shadow=0.;
  if(hasRing){
    float k=-dot(N,ringN)/dot(sun,ringN);
    if(k>0.)shadow=belt(length(N+sun*k))*.68;
  }
  vec3 albedo=base,glow=vec3(0.);
  if(kind<.5){
    float height=a*.60+g*.29+d*.18;
    float land=smoothstep(.57,.59,height);
    float cap=smoothstep(.84,.94,abs(p.y)+.37*(g-.5));
    vec3 sea=mix(base*vec3(.17,.31,.47),base,smoothstep(.21,.625,height));
    vec3 rock=mix(vec3(.08,.21,.23),vec3(.54,.60,.56),smoothstep(.38,.70,d));
    if(seed>10.)rock*=vec3(.64,1.24,.84);
    albedo=mix(sea,rock,land);
    albedo=mix(albedo,ice,cap);
    vec3 wind=vec3(g-.5,a-.5,0.)*.81+vec3(.26*p.y,.1,.16);
    float cloud=fb(f*2.6+wind*5.4);
    float vapor=smoothstep(.456,.705,cloud*.78+d*.22);
    float edge=smoothstep(.45,.62,cloud+.055*(d-.5));
    albedo*=1.-.42*edge;
    albedo=mix(albedo,vec3(.94,.97,1.),min(1.,vapor*1.28));
    glow+=vec3(.91,.92,1.)*pow(max(0.,dot(reflect(-sun,N),V)),36.)*.6*(1.-vapor)*(1.-land);
    float coast=smoothstep(.63,.78,n(f*128.))*land*(1.-vapor)*smoothstep(.55,.66,n(f*13.));
    glow+=vec3(.98,.67,.31)*coast*(1.-day)*.54;
  }else if(kind<1.5){
    float dust=fb(f*34.);
    float fracture=pow(max(0.,1.-abs(a+g*.36+d*.11-.76)*96.),2.);
    albedo=mix(base*.29,ice,smoothstep(.27,.71,a*.45+g*.32+d*.23));
    albedo*=.57+d*.40+dust*.36;
    albedo+=ice*fracture*.34;
  }else if(kind<2.5){
    float crack=abs(a*.43+g*.34+d*.23-.49);
    float lava=exp(-crack*85.)*smoothstep(.33,.64,d);
    albedo=mix(vec3(.075,.047,.081),base*.72,smoothstep(.19,.77,g*d*1.91));
    glow+=mix(base,ice,lava)*(.95*lava+.25*exp(-crack*28.));
  }else if(kind<3.5){
    float hot=(g*.31+d*.35+.34*fb(f*48.+g));
    gl_FragColor=vec4(mix(base,ice,smoothstep(.31,.68,hot))*(.84+.16*cosA)+fres*.21,1.);return;
  }else{
    float y=p.y*42.+(a-.5)*3.3+(g-.5)*.89;
    float gas=fb(vec3(p.x*2.,y,p.z*2.)+seed);
    float band=.14*sin(y*1.9)+.86*gas;
    albedo=mix(base*.37,ice,smoothstep(.12,.79,band+.21*d));
  }
  vec3 haze=kind<.5?mix(base,vec3(.17,.48,1.),.62):base;
  vec3 color=albedo*light*(1.-shadow)+glow+vec3(.003,.01,.024);
  color+=haze*(.09+.6*day)*pow(1.-cosA,2.);
  color+=ice*(.16+.89*day)*pow(1.-cosA,8.);
  color+=ice*.082*exp(-abs(mu)*8.);
  gl_FragColor=vec4(color,1.);
}`
const ringShader=noise+ringNoise+`
varying vec3 local,normalW,viewRay;
uniform vec3 sun,ice;
void main(){
  float r=length(local);
  float alpha=belt(r);
  float shadow=smoothstep(.91,1.04,length(cross(local,sun)));
  if(dot(local,sun)>0.)shadow=1.;
  vec3 tint=mix(vec3(.84,.77,.66),ice,smoothstep(1.48,2.29,r));
  gl_FragColor=vec4(tint*(.11+shadow*.94),alpha*.96);
}`
const atmosphere=`
varying vec3 normalW,viewRay;
uniform vec3 sun,ice,base;
uniform float kind;
void main(){
  vec3 N=normalize(normalW),V=normalize(viewRay);
  float cosA=dot(N,V);
  float light=clamp(.28+dot(sun,N),.08,1.);
  float edge=max(0.,.871-sqrt(max(0.,1.-cosA*cosA)));
  float h=max(0.,sqrt(max(0.,1.-cosA*cosA))-.870);
  vec3 haze=mix(base,ice,.24);
  gl_FragColor=vec4(haze,(.38*exp(-h*39.)+.21*exp(-h*164.))*light*(1.-smoothstep(.097,.13,h)));
}`
const rgb=hex=>new T.Color(hex).convertLinearToSRGB()
export function planets(scene,field,glow){
  const sphere=new T.SphereGeometry(1,112,72)
  return worlds.map((w,i)=>{
    const holder=new T.Group()
    scene.add(holder)
    holder.position.fromArray(w.p);holder.scale.setScalar(w.r)
    const sun=new T.Vector3().fromArray(i===3?[0,1,0]:unit(sub(worlds[3].p,w.p)))
    const spin=new T.Quaternion().setFromEuler(new T.Euler(.18,0,.37*(w.ring||1),'ZXY'))
    const normal=new T.Vector3(0,1,0).applyQuaternion(spin)
    const uniforms={sun:{value:sun},field:{value:field},base:{value:rgb(w.color)},ice:{value:rgb(w.light)},
      seed:{value:4.3+i*3.7},kind:{value:w.kind},hasRing:{value:!!w.ring},ringN:{value:normal}}
    const surface=new T.Mesh(sphere,new T.ShaderMaterial({uniforms,vertexShader:planetVertex,fragmentShader:surfaceShader}))
    surface.quaternion.copy(spin);holder.add(surface)
    if(w.ring){
      const ringGeo=new T.RingGeometry(1.28,2.46,196)
      ringGeo.rotateX(-Math.PI/2);ringGeo.applyQuaternion(spin)
      const ring=new T.Mesh(ringGeo,new T.ShaderMaterial({
        uniforms,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
        vertexShader:planetVertex,fragmentShader:ringShader
      }))
      holder.add(ring)
    }
    if(w.kind===3){
      flare(holder,glow,0,0,0,15,0xff9433,1.3)
      flare(holder,glow,0,0,0,6.1,0xffd87b,1.75)
    }else{
      const air=new T.Mesh(sphere,new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
        blending:T.AdditiveBlending,side:T.BackSide,vertexShader:planetVertex,fragmentShader:atmosphere}))
      air.scale.setScalar(1.15)
      holder.add(air)
    }
    return {w,holder,surface,spin}
  })
}
