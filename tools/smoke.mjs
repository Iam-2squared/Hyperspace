// Only the test provider on loopback receives these synthetic credentials.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {chromium} from 'playwright'

const port=44173
const server=spawn(process.execPath,['tools/local.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']})
let browser
const errors=[]
async function launch(n,software){
  const p=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true})
  p.on('pageerror',e=>errors.push(e.message))
  const images=new Set()
  p.on('response',res=>{
    if(res.url().endsWith('.webp')){
      if(res.ok())images.add(new URL(res.url()).pathname)
      else errors.push('Failed to load '+res.url())
    }
  })
  p.on('console',m=>{if(/THREE.WebGLProgram: Shader Error/.test(m.text()))errors.push(m.text())})
  if(software)await p.addInitScript(()=>{
    const original=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type==='webgl2'?null:original.call(this,type,...args)
    }
  })
  await p.goto('http://127.0.0.1:'+port)
  await p.waitForSelector('#submit:enabled')
  assert.equal(await p.isVisible('#hud'),false)
  assert.equal(await p.evaluate(()=>!!document.querySelector('#space').getContext('webgl2')),!software)
  if(software)for(const [width,height] of [[1366,768],[844,390],[568,320],[320,568],[393,852]]){
    await p.setViewportSize({width,height})
    const bounds=await p.locator('#submit').boundingBox()
    assert.ok(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=width && bounds.y+bounds.height<=height)
  }
  await p.fill('#number',String(n));await p.fill('#pin','0000');await p.tap('#submit')
  await p.waitForSelector('#hud')
  if(software)for(const file of ['scout','nereid','dust','kestrel'])assert.ok(images.has('/'+file+'.webp'),file)
  else assert.equal(images.size,0)
  return p
}
try{
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Dev server unavailable')})])
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
    args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  for(const software of [false,true]){
    const p=await launch(software?2:1,software)
    await p.tap('#camera');await p.waitForSelector('#cockpit')
    assert.equal(await p.getAttribute('#camera','aria-label'),'三人称に切り替え')
    await p.keyboard.press('c')
    assert.equal(await p.isVisible('#cockpit'),false)
    await p.tap('#action')
    await p.waitForSelector('#observations details[open]')
    assert.match(await p.textContent('#observations'),/ネレイド/)
    await p.tap('#nextMap')
    assert.equal(await p.textContent('#mapName'),'ルマ')
    if(software)for(const [width,height] of [[1366,768],[844,390],[568,320],[320,568],[393,852]]){
      await p.setViewportSize({width,height})
      await p.waitForTimeout(350)
      const pins=await p.locator('.pinBody').evaluateAll(pins=>pins.map(b=>{
        const r=b.getBoundingClientRect()
        return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b
      }))
      assert.ok(pins.length===9 && pins.every(Boolean),width+' x '+height+' inaccessible target')
    }
    await p.tap('#go')
    await p.waitForFunction(()=>document.querySelector('#mode').textContent.startsWith('自動航行'))
    await p.reload();await p.waitForSelector('#hud')
    assert.equal(await p.textContent('#world'),'ルマ')
    await p.waitForFunction(()=>document.querySelector('#mode').textContent==='観測圏内',{timeout:20000})
    await p.tap('#action');await p.waitForSelector('#bookPane')
    assert.equal(await p.locator('#observations details').count(),2)
    await p.tap('#dismiss');await p.tap('#settings')
    await p.fill('#shipName','こだま7');await p.tap('#colors button:nth-child(3)');await p.tap('#apply')
    await p.waitForSelector('#modal',{state:'hidden'})
    await p.reload();await p.tap('#settings')
    assert.equal(await p.inputValue('#shipName'),'こだま7')
    assert.equal(await p.getAttribute('#colors button:nth-child(3)','aria-pressed'),'true')
    await p.tap('#guide');await p.tap('#back')
    await p.tap('#atlas');await p.tap('[data-id=aurelia]');await p.tap('#go')
    await p.waitForFunction(()=>document.querySelector('#mode').textContent.startsWith('自動航行'))
    await p.keyboard.down('w')
    await p.waitForFunction(()=>document.querySelector('#mode').textContent==='手動操縦')
    await p.keyboard.up('w')
    const stick=await p.locator('#stick').boundingBox()
    const cx=stick.x+stick.width/2,cy=stick.y+stick.height/2
    const cdp=await p.context().newCDPSession(p)
    const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
    await touch('touchStart',[{x:cx,y:cy}]);await touch('touchMove',[{x:cx+42,y:cy-31}])
    await p.waitForFunction(()=>document.getElementById('thumb').style.transform.length>0)
    await touch('touchEnd',[])
    await p.tap('#settings')
    if(software){
      let moves=0
      p.on('websocket',ws=>ws.on('framereceived',e=>{if(String(e.payload).includes('"op":"move"'))moves++}))
      await p.tap('#online')
      const q=await launch(3,true);await q.tap('#settings');await q.tap('#online');await q.tap('#dismiss')
      await p.waitForFunction(()=>document.getElementById('networkState').textContent.includes('2隻'))
      await q.keyboard.down('w');await q.waitForTimeout(1300);await q.keyboard.up('w')
      assert.ok(moves>=2)
      await p.tap('#dismiss');await p.tap('#atlas')
      await p.tap('#fleetList button')
      await p.waitForSelector('#modal',{state:'hidden'})
      await p.tap('#settings')
      await q.tap('#settings');await q.tap('#online')
      await p.waitForFunction(()=>document.getElementById('networkState').textContent.includes('1隻'))
      await q.close();console.log('Live fleet — join, movement, disconnect passed')
    }
    await p.tap('#logout');await p.waitForSelector('#login')
    assert.deepEqual(errors,[])
    console.log((software?'Canvas':'WebGL')+' — login, views, scan, map, reload in flight, arrival, ship edits, manual override, touch, logout passed')
    await p.close()
  }
}finally{await browser?.close();server.kill()}
