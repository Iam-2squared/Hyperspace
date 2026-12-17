// Runs only against a private loopback server with an in-memory identity provider.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {chromium} from 'playwright'

const port=44173
const server=spawn(process.execPath,['tools/local.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']})
let browser
try{
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Dev server unavailable')})])
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  for(const software of [false,true]){
    const p=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    if(software)await p.addInitScript(()=>{
      const original=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        return type==='webgl2'?null:original.call(this,type,...args)
      }
    })
    await p.goto('http://127.0.0.1:'+port)
    await p.waitForSelector('#submit:enabled')
    assert.equal(await p.isVisible('#start'),false)
    assert.equal(await p.locator('#space').getAttribute('data-engine')!==null,!software)
    for(const [width,height] of [[1366,768],[844,390],[320,568],[393,852]]){
      await p.setViewportSize({width,height})
      const bounds=await p.locator('#submit').boundingBox()
      assert.ok(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=width && bounds.y+bounds.height<=height)
    }
    await p.fill('#number',software?'2':'1')
    await p.fill('#pin','0000')
    await p.tap('#submit')
    await p.waitForSelector('#start')
    assert.equal(await p.getAttribute('#firstPerson','aria-pressed'),'true')
    for(const [width,height] of [[568,320],[844,390],[320,568],[393,852]]){
      await p.setViewportSize({width,height})
      const rect=await p.locator('#launch').boundingBox()
      assert.ok(rect.x>=0 && rect.y>=0 && rect.x+rect.width<=width && rect.y+rect.height<=height)
    }
    await p.tap('#thirdPerson')
    assert.equal(await p.getAttribute('#thirdPerson','aria-pressed'),'true')
    await p.tap('#firstPerson')
    await p.tap('#sound')
    await p.tap('#helpBtn')
    await p.waitForSelector('#guide')
    await p.tap('#accept')
    await p.tap('#start')
    await p.waitForSelector('#cockpit')
    const [radar,stickBox]=await Promise.all(['#scope','#stick'].map(id=>p.locator(id).boundingBox()))
    assert.ok(radar.x>=stickBox.x+stickBox.width && radar.x+radar.width<=393)
    await p.waitForFunction(()=>parseFloat(document.getElementById('speed').textContent)>1.02)
    await p.tap('#camera')
    assert.equal(await p.isVisible('#cockpit'),false)
    assert.equal(await p.getAttribute('#camera','aria-label'),'一人称に切り替え')
    await p.keyboard.press('c')
    await p.waitForSelector('#cockpit')
    await p.waitForSelector('#result',{timeout:90000})
    await p.waitForSelector('#rows .mine')
    assert.equal(await p.textContent('#result'),await p.textContent('#rows .mine b:last-child'))
    await p.tap('#accept')
    await p.waitForSelector('#cockpit')
    await p.keyboard.press('c')
    assert.equal(await p.isVisible('#cockpit'),false)
    const stick=await p.locator('#stick').boundingBox()
    const cx=stick.x+stick.width/2,cy=stick.y+stick.height/2
    const session=await p.context().newCDPSession(p)
    const touch=(type,points)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:points})
    await touch('touchStart',[{x:cx,y:cy}])
    await touch('touchMove',[{x:cx+49,y:cy-32}])
    await p.waitForFunction(()=>document.getElementById('thumb').style.transform.length>0)
    await touch('touchEnd',[])
    await p.tap('#pause')
    await p.waitForSelector('dialog[open]')
    const at=await p.textContent('#reading')
    await p.waitForTimeout(300)
    assert.equal(at,await p.textContent('#reading'))
    await p.tap('#exit')
    await p.tap('#ranks')
    await p.waitForSelector('#rows .mine')
    await p.tap('#dismiss')
    await p.reload()
    await p.waitForSelector('#start')
    assert.equal(await p.getAttribute('#thirdPerson','aria-pressed'),'true')
    await p.tap('#logout')
    await p.waitForSelector('#login')
    assert.deepEqual(errors,[])
    console.log((software?'Canvas':'WebGL')+' — auth, both cameras, acceleration, touch, crash, score, retry, pause, board, reload, logout passed')
    await p.close()
  }
}finally{
  await browser?.close()
  server.kill()
}
