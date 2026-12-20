// Rebuild the lightweight renderer's textures from our WebGL models.
// Normal builds serve the checked-in files and do not need Chromium.
import {build} from 'esbuild'
import {writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {worlds} from '../src/universe.js'
const browser=await chromium.launch({
  executablePath:process.env.CHROME_BIN||undefined,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']
})
try{
  const p=await browser.newPage()
  p.on('pageerror',err=>console.error(err.message))
  const {outputFiles}=await build({write:false,bundle:true,stdin:{resolveDir:process.cwd(),contents:`
    import {starfield,planets} from './src/cosmos.js'
    import {shipModel,makeGlow} from './src/ship.js'
    import * as T from 'three'
    const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
    const save=q=>renderer.domElement.toDataURL('image/webp',q).split(',')[1]
    const sky=new T.Scene(),glow=makeGlow(),space=new T.Scene()
    const {field}=starfield(renderer,sky,glow)
    const bodies=planets(space,field,glow)
    window.dust=()=>{
      const scene=new T.Scene()
      const shader=new T.ShaderMaterial({
        uniforms:sky.children[0].material.uniforms,
        vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:'varying vec2 v;uniform sampler2D dust;void main(){gl_FragColor=vec4(texture2D(dust,v).rgb,1.);}'
      })
      scene.add(new T.Mesh(new T.PlaneGeometry(2,2),shader))
      renderer.setSize(2048,1024)
      renderer.render(scene,new T.OrthographicCamera(-1,1,1,-1,0,1))
      return save(.88)
    }
    window.planet=id=>{
      const body=bodies.find(o=>o.w.id===id)
      const {w,holder,surface}=body
      for(const b of bodies)b.holder.visible=b===body
      holder.position.set(0,0,0)
      holder.scale.setScalar(1)
      surface.rotateY(1.26)
      if(w.kind===3)for(const child of holder.children)if(child.isSprite)child.visible=false
      // The software renderer uses a fixed viewing angle for each planet.
      const sun=surface.material.uniforms.sun.value
      sun.set(-.83,.52,.48).normalize()
      const extent=w.ring?2.56:1.28,side=id==='nereid'?1024:640
      const camera=new T.PerspectiveCamera(2*Math.atan(1.28/7)*180/Math.PI,extent/1.28,.1,24)
      camera.position.z=7
      renderer.setSize(w.ring?side*2:side,side)
      renderer.render(space,camera)
      return save(.86)
    }
    window.sprite=intro=>{
      const world=new T.Scene(),model=shipModel(glow)
      const camera=new T.PerspectiveCamera(24,416/256,.1,50)
      renderer.setSize(intro?1248:832,intro?768:512)
      camera.position.z=intro?14.2:12.8
      const tilt=new T.Group()
      tilt.add(model.group)
      if(intro){
        tilt.rotation.set(.47,0,.26)
        tilt.position.y=.78
        model.group.rotation.set(0,-.98,-.18,'YXZ')
      }else{
        model.group.rotation.x=.38
        model.group.position.y=.38
      }
      model.burn(intro?3.2:2.4,0)
      world.add(tilt,new T.HemisphereLight(0xcbe8ff,0x566583,.49))
      for(const [rgb,intensity,x,y,z] of [[0xfff5e3,2.78,-5,6,1.7],[0x8addff,3.8,3,2,-4],[0x769ad4,.87,4,-2,3]]){
        const l=new T.DirectionalLight(rgb,intensity)
        l.position.set(x,y,z);world.add(l)
      }
      renderer.render(world,camera)
      return save(.94)
    }
  `}})
  await p.addScriptTag({content:outputFiles[0].text})
  const emit=(name,data)=>writeFile('public/'+name+'.webp',Buffer.from(data,'base64'))
  await emit('dust',await p.evaluate(()=>window.dust()))
  for(const w of worlds)await emit(w.id,await p.evaluate(id=>window.planet(id),w.id))
  await emit('scout',await p.evaluate(()=>window.sprite(true)))
  await emit('kestrel',await p.evaluate(()=>window.sprite(false)))
}finally{await browser.close()}
