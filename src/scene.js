import * as T from 'three'
import { makeGlow, flare, shipModel } from './ship.js'
import { makeSky, systems, systemIndex } from './sky.js'
import { random, clamp, zAt, contact, spinAt, HZ } from './flight.js'
import { perspective, warningFor } from './camera.js'
import { salvageMeshes, orientation } from './salvage.js'

export function asteroid(seed,detail) {
  const rng=random(seed),g=new T.IcosahedronGeometry(1,detail)
  const p=g.attributes.position, c=[],v=new T.Vector3()
  const a=rng()*7,b=rng()*8
  const sx=.93+rng()*.19, sy=.89+rng()*.19
  for(let i=0;i<p.count;i++) {
    v.fromBufferAttribute(p,i)
    const {x,y,z}=v
    const d=.975+.102*Math.cos(4*x+a)*Math.sin(y*3-b)+.084*Math.sin(z*7+a+y*4)*Math.cos(y*6+b)
      +.062*Math.cos(y*12+b-x*7)*Math.cos(z*11+b-x*8)+.028*Math.cos((x+y+z)*37)
    p.setXYZ(i,x*d*sx,y*d*sy,z*d)
    const hue=.83+.13*Math.cos(z*7+x*13+b)+.15*Math.sin(y*18+a)+rng()*.17
    c.push(hue*.8,hue*.78,hue*.76)
  }
  g.setAttribute('color',new T.Float32BufferAttribute(c,3))
  g.computeVertexNormals()
  return g
}
function stoneMap(){
  const size=256,data=new Uint8Array(size*size),rng=random(46)
  data.fill(140)
  for (const res of [8,16,32,64,128,256]){
    const a=Array.from({length:res*res},()=>rng()-.5)
    for(let x=0;x<size;x++) for(let y=0;y<size;y++){
      const u=x*res/size,v=y*res/size, i=u|0,j=v|0
      const p=(xx,yy)=>a[xx%res+yy%res*res]
      const n=(p(i,j)*(1-u+i)+p(i+1,j)*(u-i))*(1-v+j)+(p(i,j+1)*(1-u+i)+p(i+1,j+1)*(u-i))*(v-j)
      data[y*size+x]=clamp(data[y*size+x]+n*69,12,250)
    }
  }
  const tex=new T.DataTexture(data,size,size,T.RedFormat)
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true
  tex.minFilter=T.LinearMipMapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true
  return tex
}

function streaks() {
  const count=1160,rng=random(61)
  const locations=[],colors=[],spec=[]
  for(let i=0;i<count;i++) {
    const angle=rng()*Math.PI*2, radius=.19+Math.pow(rng(),.67)*6.1
    const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius
    spec.push([x,y,rng()*36,rng()])
    locations.push(x,y,0,x,y,0)
    const a=.28+rng()*.72
    colors.push(.17*a,.51*a,1*a, .008,.014,.071)
  }
  const geo=new T.BufferGeometry()
  const pos=new T.Float32BufferAttribute(locations,3)
  pos.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position',pos)
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const mesh=new T.LineSegments(geo,new T.LineBasicMaterial({vertexColors:true,blending:T.AdditiveBlending,transparent:true,depthWrite:false}))
  mesh.frustumCulled=false
  return {mesh, update(time,warp,phase,speed,pilot) {
    const n=Math.min(count,Math.round((pilot?260:205)+100*(speed-1)+warp*930))
    for(let i=0;i<n;i++){
      const [x,y,p,a]=spec[i]
      const z=((p+time*(5.4+3*a)+phase*144)%36)-32.7
      pos.setZ(i*2,z);pos.setZ(i*2+1,z-((.066+a*.40)*speed+warp*(6+8*a)))
    }
    pos.needsUpdate=true
    geo.setDrawRange(0,n*2)
    mesh.material.opacity=Math.min(1,.58+(speed-1)*.12+warp*.42)
  }}
}

export function createScene(canvas) {
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance'})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(42,1,.04,130)
  const sky=makeSky(renderer),glow=makeGlow(),ship=shipModel(glow)
  const shipTilt=new T.Group()
  shipTilt.add(ship.group);scene.add(shipTilt)
  function light(color,x,y,z){
    const l=new T.DirectionalLight(color,1)
    l.position.set(x,y,z);scene.add(l);return l
  }
  const sun=light(0xfff2dd,-5,6,1.7),rim=light(0x7adeff,3,2,-4),back=light(0x769ad4,4,-2,3)
  const hemi=new T.HemisphereLight(0xbed5ff,0x57607a,.52)
  scene.add(hemi)
  const mats=new T.MeshStandardMaterial({color:0x9b9491,flatShading:true,vertexColors:true,roughness:.93,bumpMap:stoneMap(),bumpScale:.0017})
  const metal=new T.MeshPhongMaterial({vertexColors:true,specular:0x405075,shininess:25,flatShading:true})
  const salvage=salvageMeshes()
  const geos=Array.from({length:5},(_,i)=>asteroid(410+i*7,5))
  const farMat=new T.MeshLambertMaterial({color:0x5e6066,flatShading:true,vertexColors:true})
  const rubble=new T.InstancedMesh(asteroid(54,1),farMat,145)
  rubble.frustumCulled=false
  scene.add(rubble)
  const dummy=new T.Object3D(),rng=random(97)
  const drifters=Array.from({length:145},()=> {
    const a=rng()*Math.PI*2,d=2.35+rng()*9.9
    return [Math.cos(a)*d,Math.sin(a)*d,rng()*39,.045+Math.pow(rng(),3)*.50,rng()*7]
  })
  const stones=Array.from({length:48},(_,i)=>{
    const s=new T.Mesh(geos[i%5],mats)
    scene.add(s);return s
  })
  // Wrecks outside the playable corridor provide close fly-bys from launch.
  const outliers=Array.from({length:10},(_,i)=>{
    const m=new T.Mesh(salvage[['hull','cargo','satellite'][i%3]],metal)
    scene.add(m)
    const a=i*2.399+.37
    return {m,x:Math.cos(a)*2.82,y:Math.sin(a)*2.82,offset:11+i*4.27}
  })
  const streak=streaks();scene.add(streak.mesh)
  const pulse=flare(scene,glow,0,0,-16,56,0x4cafff,0)
  const hitLight=flare(scene,glow,0,0,.2,1.8,0xff6b23,0)
  const sparks=new T.InstancedMesh(new T.TetrahedronGeometry(1),new T.MeshBasicMaterial({color:0xffb452}),96)
  sparks.frustumCulled=false; scene.add(sparks)
  const debris=Array.from({length:96},()=>new T.Vector3(rng()-.5,rng()-.5,rng()-.24).normalize().multiplyScalar(1+rng()*3.1))
  const titleRocks=[
    [.47,.185,.024,4],[.944,.764,.036,3],[.885,.12,.01,1],[.966,.124,.073,0],
    [.567,.81,.018,4],[.582,.819,.007,3],[.662,.205,.005,3],[.43,.66,.012,2],[.431,.688,.005,2],
    [.375,.80,.006,1],[.804,.69,.009,1],[.855,.728,.004,2],[.88,.218,.009,2],[.941,.837,.012,2],
    [.055,.894,.062,3],[.14,.851,.012,1],[.342,.087,.005,0],[.823,.094,.006,2],
    [.452,.157,.006,1],[.208,.236,.008,3]
  ]
  let w=0,h=0,ratio=1,quality=1,mode
  const v=new T.Vector3(),warning=document.querySelector('#warning')
  function resize() {
    const cw=canvas.clientWidth,ch=canvas.clientHeight
    if(!cw||!ch||(w===cw&&h===ch))return
    w=cw;h=ch;ratio=w/h
    renderer.setPixelRatio(Math.min(1.85,devicePixelRatio,Math.sqrt(2260000/(w*h)))*quality)
    renderer.setSize(w,h,false)
    camera.aspect=ratio
  }
  function menu(t) {
    scene.background=sky(-1,w,h)
    camera.rotation.z=0
    camera.position.set(0,0,12)
    camera.fov=42;camera.updateProjectionMatrix()
    const height=24*Math.tan(Math.PI*42/360)
    const portrait=ratio<.94, narrow=ratio<1.26, short=h<510
    const sx=portrait?.473:short?.731:narrow?.736:.724,sy=portrait?(h<685?.238:.259):.49
    shipTilt.position.set((sx-.5)*height*ratio, (.5-sy)*height+.036*Math.cos(t*.72),0)
    const scale=height*(portrait?Math.min(.117*ratio,.067):Math.min(.0605*ratio,.118))
    shipTilt.scale.setScalar(scale)
    shipTilt.rotation.set(.43+.036*Math.cos(t*.42),0,.22+.034*Math.sin(t*.38))
    ship.group.rotation.set(0,2.14+.095*Math.sin(t*.29),.29+.071*Math.cos(t*.28),'YXZ')
    ship.burn(2.23,t)
    sun.intensity=2.46;rim.intensity=4.35;rim.color.set(0x6bb6ff);back.intensity=.59;hemi.intensity=.52
    for(let i=0;i<titleRocks.length;i++){
      const [x,y,r,k]=titleRocks[i],s=stones[i]
      s.visible=!portrait||y<.35
      s.geometry=geos[k];s.material=mats
      const yy=portrait?y*.94+.068:y
      const hh=height*1.32
      s.position.set((x-.5)*hh*ratio+.055*Math.cos(t*.19+i),(.5-yy)*hh+.036*Math.sin(t*.48+i),-3.84)
      s.rotation.set(k+i*.7,t*.052+i*1.5,i)
      s.scale.setScalar(r*hh*(portrait?.52:1))
    }
  }
  function play(f,t,sub,impact,pilot,reduced) {
    const s=f.sector
    const lens=perspective(f,sub,ratio,pilot,reduced)
    const {wp,warp,time,flow,speed}=lens
    const zone=systemIndex(s+(wp>.55?1:0))
    scene.background=sky(zone,w,h)
    sun.intensity=2.58;back.intensity=.94;hemi.intensity=.67;rim.intensity=3.67
    rim.color.set(systems[zone][2])
    camera.position.set(lens.x,lens.y,lens.z)
    camera.rotation.z=lens.roll
    camera.fov=2*Math.atan(lens.lens)*180/Math.PI
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[9]=lens.center*2-1
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
    shipTilt.visible=!pilot
    shipTilt.position.set(f.x,f.y,0)
    shipTilt.rotation.set(.245+f.vy*2.4, -f.vx*3.4,-f.vx*7.5)
    shipTilt.scale.setScalar(.055-.017*warp)
    ship.group.rotation.set(0,0,0)
    ship.burn(2.3+speed*.69+warp*12+Math.hypot(f.vx,f.vy)*11,t)
    const tau=(f.tick+sub)/HZ
    pulse.material.opacity=warp*.71
    streak.mesh.visible=true
    streak.mesh.position.set(lens.x*.78,lens.y*.78,lens.z-3.35)
    streak.update(flow,warp,wp+s,speed,pilot)
    if(wp===0) {
      let warn=null
      f.obstacles.forEach((body,i)=>{
        const mesh=stones[i],rock=body.kind==='rock'
        const z=zAt(body,time)
        if(z>lens.z+body.r)return
        mesh.geometry=rock?geos[body.key%5]:salvage[body.kind]
        mesh.material=rock?mats:metal
        mesh.visible=true
        mesh.position.set(body.x,body.y,z)
        if(rock) mesh.rotation.set(body.key%89+tau*.36,body.key%21+tau*.58,tau*.18,'XYZ')
        else {
          const {pitch,yaw}=orientation(body,tau)
          mesh.rotation.set(pitch,yaw,spinAt(body,time),'ZXY')
        }
        const appear=clamp((time-body.born)/6,0,1)
        mesh.scale.setScalar(body.r*appear)
        const left=body.at-time
        if(impact<0 && left<50 && left>1 && contact(body,f.x,f.y) && (!warn||left<warn.left))
          warn={left,mesh}
      })
      if(warn){
        const p=v.copy(warn.mesh.position).project(camera)
        const diameter=warn.mesh.scale.x*h/(lens.lens*(lens.z-warn.mesh.position.z))
        warningFor(warning,(p.x+1)*w/2,(1-p.y)*h/2,diameter)
      }
    }
    if(warp<.8) {
      for(const {m,x,y,offset} of outliers){
        const depth=(offset+flow*4.25)%43
        m.visible=true
        m.position.set(x,y,depth-38)
        m.rotation.set(tau*.25+offset,offset+tau*.31,tau*.6+offset)
        m.scale.setScalar((.44+.2*Math.cos(offset))*(1-warp)*clamp(depth*.25,0,1))
      }
      rubble.visible=true
      drifters.forEach(([x,y,z,r,key],i)=>{
        // Side debris always clears the entire manoeuvring envelope.
        const p=(z+flow*(5.95+key*.32))%39
        dummy.position.set(x,y,p-36)
        dummy.rotation.set(key+tau*.18,i+tau*.29,i*.172)
        dummy.scale.setScalar(r*(1-warp)*clamp(p/4,0,1))
        dummy.updateMatrix();rubble.setMatrixAt(i,dummy.matrix)
      })
      rubble.instanceMatrix.needsUpdate=true
    }
    if(impact>=0) {
      shipTilt.visible=false
      hitLight.position.set(f.x,f.y,pilot?-.46:.4)
      hitLight.material.opacity=clamp(1.25-impact*2,0,1)
      hitLight.scale.setScalar(1.1+impact*3.7)
      sparks.visible=impact<1.1
      debris.forEach((d,i)=>{
        dummy.position.set(f.x,f.y,pilot?-.59:0).addScaledVector(d,impact)
        dummy.scale.set(.014,.01,.08).multiplyScalar(Math.max(0,1.08-impact))
        dummy.quaternion.setFromUnitVectors(v.set(0,0,1),d.clone().normalize())
        dummy.updateMatrix();sparks.setMatrixAt(i,dummy.matrix)
      })
      sparks.instanceMatrix.needsUpdate=true
    }
    return lens
  }
  return {
    soften(){ if(quality>.65){quality*=.82;w=0} },
    frame(f,t,sub,impact=-1,pilot=false,reduced=false) {
      resize()
      if(!w)return
      if(mode!==!!f) {mode=!!f;warning.hidden=true}
      warning.hidden=true
      for (const s of stones)s.visible=false
      for (const entry of outliers)entry.m.visible=false
      shipTilt.visible=true
      sparks.visible=rubble.visible=streak.mesh.visible=false
      pulse.material.opacity=hitLight.material.opacity=0
      const progress=f?play(f,t,sub,impact,pilot,reduced):menu(t)
      renderer.render(scene,camera)
      return progress
    }
  }
}
