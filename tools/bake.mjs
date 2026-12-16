// Optional art build. The three WebP plates are derived only from our models.
// Run with Playwright + Chromium available. Normal builds use the checked-in files.
import {build} from 'esbuild'
import {writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({
  executablePath:process.env.CHROME_BIN||undefined,
  args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']
})
try{
  const p=await browser.newPage({viewport:{width:1536,height:960}})
  p.on('pageerror',err=>console.error(err.message))
  await p.setContent('<style>html,body{margin:0}canvas{width:100vw;height:100vh}</style><canvas></canvas><div id="warning"></div>')
  const {outputFiles}=await build({write:false,bundle:true,stdin:{resolveDir:process.cwd(),contents:`
    import {createScene} from './src/scene.js'
    import {shipModel,makeGlow} from './src/ship.js'
    import * as T from 'three'
    const canvas=document.querySelector('canvas'),scene=createScene(canvas)
    window.plate=()=>{
      scene.frame(null,1,0)
      return canvas.toDataURL('image/webp',.88).split(',')[1]
    }
    window.sprite=()=>{
      const renderer=new T.WebGLRenderer({alpha:true,antialias:true})
      renderer.setSize(416,256)
      const world=new T.Scene(),model=shipModel(makeGlow()),camera=new T.PerspectiveCamera(24,416/256,.1,50)
      camera.position.z=12.8
      model.group.rotation.x=.38;model.group.position.y=.38
      model.burn(2.4,0)
      world.add(model.group,new T.HemisphereLight(0xbed5ff,0x57607a,.64))
      for(const [rgb,intensity,x,y,z] of [[0xfff2dd,2.58,-5,6,1.7],[0x85dbff,3.67,3,2,-4],[0x769ad4,.94,4,-2,3]]){
        const l=new T.DirectionalLight(rgb,intensity)
        l.position.set(x,y,z);world.add(l)
      }
      renderer.render(world,camera)
      return renderer.domElement.toDataURL('image/webp',.96).split(',')[1]
    }
  `}})
  await p.addScriptTag({content:outputFiles[0].text})
  for(const [width,height,name] of [[1536,960,'hangar'],[780,1688,'hangar-mobile'],[416,256,'kestrel']]){
    await p.setViewportSize({width,height})
    const art=await p.evaluate(ship=>ship?window.sprite():window.plate(),name==='kestrel')
    await writeFile('public/'+name+'.webp',Buffer.from(art,'base64'))
  }
}finally{await browser.close()}
