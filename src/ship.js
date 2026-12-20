import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from './flight.js'

function finishMap() {
  const c=document.createElement('canvas')
  c.width=c.height=512
  const p=c.getContext('2d'), rng=random(712)
  p.fillStyle='#efefed'; p.fillRect(0,0,512,512)
  for(let i=0;i<18000;i++){
    p.fillStyle='rgba(35,34,32,'+rng()*.07+')'
    p.fillRect(rng()*512,rng()*512,rng()*1.7,1+rng()*4)
  }
  for(let i=0;i<32;i++){
    const x=Math.floor(rng()*10)*51.2,y=Math.floor(rng()*8)*64
    p.strokeStyle='rgba(24,29,32,.36)'
    p.fillStyle='rgba(30,33,39,'+rng()*.08+')'
    p.fillRect(x,y,51,64); p.strokeRect(x,y,51,64)
    p.fillStyle='#707375'; p.fillRect(x+3,y+3,1.7,1.7);p.fillRect(x+46,y+3,1.7,1.7)
  }
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4
  return tex
}
export function makeGlow(){
  const c=document.createElement('canvas')
  c.width=c.height=128
  const p=c.getContext('2d'),g=p.createRadialGradient(64,64,0,64,64,64)
  for(const [s,a] of [[0,1],[.08,.86],[.23,.42],[.5,.13],[1,0]]) g.addColorStop(s,'rgba(255,255,255,'+a+')')
  p.fillStyle=g;p.fillRect(0,0,128,128)
  return new T.CanvasTexture(c)
}
export function flare(group,texture,x,y,z,size,color,opacity=1) {
  const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,color,opacity,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  sprite.position.set(x,y,z);sprite.scale.setScalar(size);group.add(sprite)
  return sprite
}

// Kestrel — twin offset turbines, ceramic armor, swept delta lifting surfaces.
// All sections are lofted along the local Z axis. Forward is negative Z.
export function shipModel(glow) {
  const group=new T.Group(), batches=new Map(),jets=[]
  const map=finishMap()
  const panel=(color,specular=0x737886,shininess=28,paint=true)=>new T.MeshPhongMaterial({
    color,specular,shininess,map:paint?map:null,flatShading:true,side:T.DoubleSide
  })
  const lit=color=>new T.MeshBasicMaterial({color,side:T.DoubleSide})
  const white=panel(0xe4e5df), gray=panel(0x9aa1a8), dark=panel(0x252e3a), steel=panel(0x535f6b),
    black=panel(0x0a101a,0x384356),red=panel(0xff4821,0xff9e74),gold=panel(0xfbb04e),
    glass=panel(0x10243a,0xd2edff,14,false),light=lit(0xb2f8ff),cyan=lit(0x1bb9ff),amber=lit(0xff4d1f)
  red.name="livery"
  function add(g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0) {
    if(g.index)g=g.toNonIndexed()
    g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z)
    g.deleteAttribute('uv1')
    if(!g.getAttribute('uv')){
      const a=g.getAttribute('position'),uv=[]
      for(let i=0;i<a.count;i++) uv.push((a.getX(i)+a.getY(i)*.5)*.57,a.getZ(i)*.54)
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    }
    if(!g.getAttribute('normal')) g.computeVertexNormals()
    if(!batches.has(m))batches.set(m,[])
    batches.get(m).push(g)
  }
  function box(m,x,y,z,w,h,d,ry=0,rz=0) {add(new T.BoxGeometry(w,h,d),m,x,y,z,0,ry,rz)}
  function cyl(m,x,y,z,a,b,length,n=12) {
    add(new T.CylinderGeometry(b,a,length,n),m,x,y,z,Math.PI/2)
  }
  function geometry(pts,m) {
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pts,3));add(g,m)
  }
  // Each ring has a broad bottom, chamfered shoulders and a narrow spine.
  function loft(m,rows,x=0) {
    let prev, pts=[]
    for(const [z,w,y,h] of rows) {
      const ring=[[-.68,-1],[.68,-1],[1,-.34],[1,.28],[.54,1],[-.54,1],[-1,.28],[-1,-.34]].map(([i,j])=>[x+i*w,y+j*h,z])
      if(prev)for(let i=0;i<8;i++){
        const j=(i+1)%8;pts.push(...prev[i],...prev[j],...ring[i],...prev[j],...ring[j],...ring[i])
      }
      else for(let i=1;i<7;i++)pts.push(...ring[0],...ring[i+1],...ring[i])
      prev=ring
    }
    for(let i=1;i<7;i++)pts.push(...prev[0],...prev[i],...prev[i+1])
    geometry(pts,m)
  }
  function plate(m,verts,thick=.025) {
    const low=verts.map(([x,y,z])=>[x,y-thick,z]),p=[]
    for(let i=1;i<verts.length-1;i++) p.push(...verts[0],...verts[i],...verts[i+1],...low[0],...low[i+1],...low[i])
    for(let i=0;i<verts.length;i++){
      const j=(i+1)%verts.length
      p.push(...verts[i],...verts[j],...low[i],...verts[j],...low[j],...low[i])
    }
    geometry(p,m)
  }
  loft(dark,[[-3.55,.132,.005,.084],[-1.6,.43,0,.23],[.32,.79,0,.33],[1.62,.62,0,.24],[2.17,.39,0,.14]])
  loft(white,[[-3.52,.135,.04,.086],[-1.64,.44,.09,.205],[-.3,.62,.13,.24],[.64,.60,.14,.25],[1.28,.4,.15,.19]])
  loft(black,[[-1.79,.185,.285,.04],[-.75,.40,.32,.34],[.28,.407,.354,.382],[.76,.31,.35,.21]])
  loft(glass,[[-1.69,.195,.31,.05],[-.73,.37,.36,.32],[.21,.38,.38,.357],[.55,.30,.38,.225]])
  loft(steel,[[-.48,.39,.356,.351],[-.418,.395,.356,.358]])
  loft(white,[[.23,.396,.38,.36],[.45,.42,.39,.31],[1.52,.32,.29,.15],[1.84,.29,.23,.13]])
  loft(red,[[-3.59,.106,.004,.074],[-3.17,.203,.045,.119]])
  plate(dark,[[-.048,.167,-3.15],[.048,.167,-3.15],[.09,.308,-1.67],[-.09,.308,-1.67]])
  for(let i=0;i<6;i++)box(black,0,.443-i*.015,1.49+i*.092,.39,.032,.053)
  for(const s of [-1,1]) {
    const wing=(m,v,h)=>plate(m,v.map(([x,y,z])=>[x*s,y,z]),h)
    wing(dark,[[.39,.02,-1.52],[1.46,.016,-.10],[3.46,-.19,1.57],[3.27,-.19,2.07],[1.02,.01,1.5],[.44,.05,1.83]],.115)
    wing(white,[[1.01,.09,-.48],[3.32,-.115,1.52],[3.16,-.116,1.85],[1.24,.09,1.39]],.074)
    wing(gray,[[1.34,.095,-.08],[2.78,-.032,1.26],[1.5,.092,.91]])
    wing(black,[[1.38,.095,.89],[3.16,-.102,1.72],[3.12,-.101,1.79],[1.37,.097,1.06]])
    wing(red,[[2.31,-.012,.605],[2.76,-.045,.985],[2.54,-.016,1.666],[2.09,.023,1.57]])
    wing(red,[[2.87,-.06,1.08],[3.34,-.10,1.478],[3.19,-.102,1.865],[2.67,-.055,1.713]])
    wing(white,[[.31,.092,-2.31],[.87,.12,-1.04],[.82,.13,-.24],[.51,.25,-.61]],.085)
    wing(red,[[.365,.116,-2.144],[.453,.126,-1.945],[.598,.215,-.69],[.536,.26,-.714]])
    wing(steel,[[1.35,.102,1.12],[2.01,.044,1.39],[1.87,.06,1.58],[1.33,.116,1.49]])
    for (let i=0;i<6;i++) box(black,s*(1.47+.085*i),.118-.007*i,1.3+i*.03,.043,.022,.18,-s*.17)
    // Central engine fairings, exposed heat exchangers and ceramic collars.
    const x=.897*s
    cyl(black,x,.045,.43,.358,.39,2.93)
    cyl(steel,x,.045,-1.064,.332,.4,.17)
    cyl(black,x,.045,-1.165,.278,.278,.05)
    cyl(steel,x,.045,-1.2,.12,.16,.15)
    cyl(red,x,.045,-.893,.404,.429,.202)
    cyl(white,x,.045,-.39,.425,.45,.774)
    cyl(gray,x,.045,.061,.446,.45,.118)
    cyl(white,x,.045,.39,.442,.43,.495)
    cyl(dark,x,.045,.969,.386,.412,.632)
    for(let i=0;i<5;i++)cyl(steel,x,.045,.704+i*.11,.416,.432,.043)
    cyl(red,x,.045,1.314,.452,.437,.211)
    cyl(gray,x,.045,1.549,.436,.37,.245)
    cyl(black,x,.045,1.875,.383,.331,.425)
    cyl(steel,x,.045,2.088,.352,.344,.085)
    cyl(cyan,x,.045,2.141,.275,.275,.034)
    cyl(light,x,.045,2.17,.214,.19,.049)
    box(red,x,.489,-.26,.125,.02,.988)
    box(black,x,.501,.374,.183,.02,.354)
    for (let i=0;i<4;i++) box(steel,x,.514,.25+i*.075,.16,.018,.028)
    for(let i=0;i<3;i++)box(gold,1.248*s,.265,.695+i*.12,.053,.037,.075)
    // Folded, canted stabilisers and bright wing-end beacons.
    wing(steel,[[1.22,.14,.124],[1.74,.948,1.567],[1.72,.91,2.004],[1.29,.155,1.637]],.09)
    wing(white,[[1.28,.211,.383],[1.738,.969,1.60],[1.72,.93,1.92],[1.324,.24,1.536]],.04)
    wing(red,[[1.622,.806,1.34],[1.748,.997,1.6],[1.744,.965,2],[1.616,.767,1.88]],.044)
    box(amber,s*1.734,.92,1.997,.058,.05,.028)
    cyl(dark,s*3.283,-.13,1.487,.06,.086,1.49,8)
    cyl(white,s*3.283,-.13,1.51,.085,.102,.84,8)
    cyl(red,s*3.283,-.13,1.116,.08,.091,.207,8)
    cyl(amber,s*3.283,-.13,2.233,.047,.047,.062,8)
    flare(group,glow,s*3.283,-.13,2.255,.44,0xff3c11)
    flare(group,glow,x,.045,2.35,2.15,0x039bff,1.04)
    flare(group,glow,x,.045,2.24,.72,0x9affff)
    const plume=new T.Mesh(new T.CylinderGeometry(.035,.245,1,12,1,true),
      new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
        vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(mix(vec3(.7,1.,1.),vec3(.01,.24,1.),smoothstep(0.,.34,v.y)),.47*pow(1.-v.y,2.5));}'}))
    plume.rotation.x=Math.PI/2;plume.position.set(x,.045,2.75)
    group.add(plume);jets.push(plume)
    box(steel,s*.448,.06,1.73,.236,.31,.32)
    box(amber,s*.456,.151,1.907,.163,.038,.023)
  }
  box(black,0,0,2.16,.61,.25,.09)
  for(let i=-2;i<=2;i++) box(cyan,i*.096,0,2.212,.065,.078,.024)
  for(const [material,list] of batches){
    const mesh=new T.Mesh(mergeGeometries(list),material)
    group.add(mesh)
    list.forEach(g=>g.dispose())
  }
  return {group,paint(hex){red.color.set(hex)},burn(power,time){for(const j of jets){
    j.scale.y=power*(1+.08*Math.sin(time*39+j.position.x))
    j.position.z=2.18+j.scale.y*.5
  }}}
}
