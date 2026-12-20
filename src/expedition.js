import * as T from 'three'
import {starfield,planets} from './cosmos.js'
import {makeGlow,shipModel} from './ship.js'
import {random} from './flight.js'
import {clamp,colors} from './universe.js'
import {canvasFlight} from './canvas-flight.js'

const yAxis=new T.Vector3(0,1,0),rot=new T.Quaternion()
export function createView(canvas){
  const ctx=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'})
  if(!ctx)return canvasFlight(canvas)
  const renderer=new T.WebGLRenderer({canvas,context:ctx,antialias:true})
  renderer.autoClear=false
  const scene=new T.Scene(),sky=new T.Scene(),craft=new T.Scene(),glow=makeGlow()
  const camera=new T.PerspectiveCamera(57,1,.05,8200),lens=new T.PerspectiveCamera(44,1,.03,50)
  const {field,scale}=starfield(renderer,sky,glow),objects=planets(scene,field,glow)
  const model=shipModel(glow),tilt=new T.Group()
  tilt.add(model.group);craft.add(tilt)
  for(const stage of [scene,craft]){
    stage.add(new T.HemisphereLight(0xcbe8ff,0x566583,.49))
    for(const [c,k,x,y,z] of [[0xfff5e3,2.78,-5,6,1.7],[0x8addff,3.8,3,2,-4],[0x769ad4,.87,4,-2,3]]){
      const light=new T.DirectionalLight(c,k);light.position.set(x,y,z);stage.add(light)
    }
  }
  const friends=new Map(),random01=random(1389),vertices=[]
  for(let i=0;i<1160;i++)vertices.push(random01()*56,random01()*56,random01()*56)
  const dust=new T.BufferGeometry()
  dust.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  const motes=new T.Points(dust,new T.ShaderMaterial({
    uniforms:{intensity:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying float a;void main(){
      vec3 q=mod(position-cameraPosition,56.)-28.;
      a=1.-smoothstep(4.,28.,length(q));
      gl_Position=projectionMatrix*viewMatrix*vec4(q+cameraPosition,1.);
      gl_PointSize=1.3+a;}`,
    fragmentShader:`varying float a;uniform float intensity;void main(){gl_FragColor=vec4(.68,.86,1.,a*intensity);}`
  }))
  motes.frustumCulled=false;scene.add(motes)
  const streaks=[],rays=[]
  for(let i=0;i<645;i++){
    const a=random01()*6.283,d=.3+random01()*5,x=Math.cos(a)*d,y=Math.sin(a)*d
    streaks.push(x,y,-2,x,y,-2);rays.push([random01()*24,random01()])
  }
  const lines=new T.BufferGeometry(),ends=new T.Float32BufferAttribute(streaks,3)
  lines.setAttribute('position',ends)
  const streams=new T.LineSegments(lines,new T.LineBasicMaterial({color:0x80ceff,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
  streams.frustumCulled=false;craft.add(streams)
  let width=0,height=0,ratio=1,quality=1,menu=null
  const v=new T.Vector3()
  function resize(){
    width=innerWidth;height=innerHeight;ratio=width/height
    const dpr=Math.min(devicePixelRatio,2,Math.sqrt(2650000/(width*height)))*quality
    renderer.setPixelRatio(dpr)
    renderer.setSize(width,height,false)
    scale.value=Math.max(.90,dpr*.94)
    camera.aspect=lens.aspect=ratio
    lens.updateProjectionMatrix()
  }
  function placeMenu(o,x,y,r,depth,span){
    o.holder.position.set((x-.5)*depth*ratio*span,(.5-y)*depth*span,-depth)
    o.holder.scale.setScalar(depth*r*span)
  }
  function project(p){
    v.fromArray(p).applyMatrix4(camera.matrixWorldInverse)
    const z=-v.z
    if(z<=.01)return {x:width*(v.x<0?-1:2),y:height*.5,z}
    v.applyMatrix4(camera.projectionMatrix)
    return {x:(v.x+1)*width/2,y:(1-v.y)*height/2,z}
  }
  function syncFleet(peers){
    for(const [key,g] of friends)if(!peers.has(key)){
      g.traverse(m=>{if(m.material?.name==='livery')m.material.dispose()})
      scene.remove(g);friends.delete(key)
    }
    for(const [key,peer] of peers){
      if(!peer.p)continue
      let hull=friends.get(key)
      if(!hull){
        hull=model.group.clone()
        hull.traverse(m=>{if(m.material?.name==='livery')m.material=m.material.clone()})
        scene.add(hull);friends.set(key,hull)
      }
      if(hull.userData.paint!==peer.color){
        hull.traverse(m=>{if(m.material?.name==='livery')m.material.color.set(colors[peer.color])})
        hull.userData.paint=peer.color
      }
      hull.position.fromArray(peer.p)
      hull.rotation.set(peer.pitch,-peer.yaw,0,'YXZ')
      const d=hull.position.distanceTo(camera.position)
      hull.visible=d>.46
      hull.scale.setScalar(.11+Math.min(.85,d*.003))
    }
  }
  return {project,soften(){if(quality>.63){quality*=.81;width=0}},
    frame(s,time,peers){
      const intro=!s,flip=menu!==intro
      const changed=width!==innerWidth||height!==innerHeight
      if(changed)resize()
      menu=intro
      const portrait=ratio<.94,span=2*Math.tan(22*Math.PI/180)
      const drive=clamp((Math.abs(s?.speed||0)-31)/36,0,1)
      const fov=intro?44:(portrait?73:56)+drive*12
      if(fov!==camera.fov||changed||flip){camera.fov=fov;camera.updateProjectionMatrix()}
      if(flip||changed){
        for(const {w,holder} of objects){
          holder.visible=!intro
          holder.position.fromArray(w.p);holder.scale.setScalar(w.r)
        }
        if(intro){
          objects[0].holder.visible=objects[1].holder.visible=true
          const r=portrait?Math.min(.254,ratio*.48):Math.min(.392,ratio*.245)
          placeMenu(objects[0],portrait?.715:.765,portrait?.158:.396,r,100,span)
          placeMenu(objects[1],portrait?.128:.484,portrait?.197:.136,portrait?.038:.044,240,span)
        }
      }
      const h=span*12
      if(intro){
        camera.position.set(0,0,0);camera.rotation.set(0,0,0)
        const x=portrait?.438:.673,y=portrait?(height<625?.245:.281):.609
        tilt.position.set((x-.5)*ratio*h,(.5-y)*h+.046*Math.cos(time*.58),-12)
        tilt.rotation.set(.47+.035*Math.cos(time*.44),0,.26+.027*Math.sin(time*.4))
        model.group.rotation.set(0,-.98+.056*Math.sin(time*.27),-.18+.042*Math.cos(time*.38),'YXZ')
        tilt.scale.setScalar(h*(portrait?Math.min(.10*ratio,.066):Math.min(.052*ratio,.100)))
        model.paint(colors[0]);model.burn(3.65,time)
      }else{
        camera.position.fromArray(s.p)
        camera.rotation.set(s.pitch,-s.yaw,-s.bank*.075,'YXZ')
        tilt.position.set(0,h*(portrait?-.152:-.191)+.013*Math.cos(time*1.21),-12)
        tilt.rotation.set(.29+s.elevation*.095,-s.bank*.23,-s.bank*.57)
        model.group.rotation.set(0,0,0)
        tilt.scale.setScalar(h*Math.min(.061,ratio*.054)*(1-drive*.15))
        model.paint(colors[s.color]);model.burn(1.55+Math.abs(s.speed)*.079,time)
      }
      tilt.visible=!s?.pilot
      for(const [i,o] of objects.entries()){
        const angle=time*(.011+i*.0016)
        o.surface.quaternion.copy(o.spin).multiply(rot.setFromAxisAngle(yAxis,angle))
      }
      syncFleet(peers)
      motes.visible=!intro
      motes.material.uniforms.intensity.value=clamp(Math.abs(s?.speed||0)*.02,.0,.76)
      streams.visible=drive>0
      if(streams.visible){
        for(let i=0;i<rays.length;i++){
          const [z,q]=rays[i],a=(z+time*(7+q*4))%24
          ends.setZ(i*2,-a);ends.setZ(i*2+1,-a-(.1+q)*drive*3)
        }
        ends.needsUpdate=true;streams.material.opacity=drive*.32
      }
      renderer.clear()
      sky.position.copy(camera.position)
      renderer.render(sky,camera);renderer.clearDepth()
      renderer.render(scene,camera);renderer.clearDepth()
      renderer.render(craft,lens)
    }}
}
