// Only our loopback auth adapter accepts the test credentials below.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {chromium} from 'playwright'

const port=44173,base='http://127.0.0.1:'+port
const server=spawn(process.execPath,['tools/local.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']})
let browser
const errors=[],traffic=new Map()
const waitFor=(p,id,value)=>p.waitForFunction(([id,value])=>document.getElementById(id).textContent===value,[id,value],{timeout:6000})
function observe(p){
  p.setDefaultTimeout(8500)
  p.on('pageerror',e=>errors.push(e.message))
  const packets=[]
  traffic.set(p,packets)
  p.on('websocket',socket=>socket.on('framereceived',({payload})=>packets.push(JSON.parse(String(payload)))))
}
async function join(n){
  const ctx=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true})
  const p=await ctx.newPage()
  observe(p)
  await p.goto(base)
  await p.waitForSelector('#submit:enabled')
  assert.equal(await p.isVisible('#arena'),false)
  await p.fill('#number',String(n));await p.fill('#pin','0000');await p.tap('#submit')
  await p.waitForSelector('#arena')
  return p
}
try{
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server unavailable')})])
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox']})
  const p=await join(1)
  await waitFor(p,'online','1')
  await p.tap('#settings');await p.tap('#close');await p.waitForSelector('#menu',{state:'hidden'})
  await p.tap('#weapon');await p.waitForSelector('#equip');await p.tap('#equip')
  for(const [width,height] of [[320,568],[568,320],[844,390],[1366,768],[768,1024],[393,852]]){
    await p.setViewportSize({width,height})
    await p.waitForTimeout(125)
    const area=await p.evaluate(()=>['pad','attack','skill','jump','weapon','health','settings'].map(id=>{
      const el=document.getElementById(id),r=el.getBoundingClientRect()
      return {id,w:r.width,x:r.x+r.width/2,y:r.y+r.height/2,ok:r.top>=0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}
    }))
    for(const a of area)assert.ok(a.ok,a.id+' at '+width)
    const [pad,attack,skill,jump]=area
    assert.ok(pad.x<skill.x&&skill.x<attack.x&&jump.x<attack.x&&skill.y<attack.y&&attack.y<jump.y)
    assert.ok(attack.w>skill.w&&attack.w>jump.w)
  }
  console.log('Mobile and desktop controls: 6 layouts OK')
  await p.tap('#settings');await p.tap('#practice');await p.waitForTimeout(240)
  assert.ok(traffic.get(p).some(a=>a.target?.id==='dummy'))
  const q=await join(2)
  await waitFor(p,'online','2');await waitFor(q,'online','2')
  assert.equal(traffic.get(q).find(r=>r.op==='ready').players.length,2)
  await q.keyboard.press('ArrowUp')
  await waitFor(q,'y','3')
  await p.tap('#attack')
  await waitFor(q,'y','0')
  assert.equal(await q.textContent('#hp'),'100')
  assert.ok(traffic.get(q).some(r=>r.action==='attack'&&!r.hits.length))
  await p.waitForTimeout(150)
  await p.tap('#attack');await waitFor(q,'hp','88')
  await p.waitForTimeout(410)
  await p.tap('#skill');await waitFor(q,'hp','64')
  await p.waitForSelector('#skill.cooling')
  await p.tap('#skill');await p.waitForSelector('#skill:not(.cooling)')
  assert.equal(await q.textContent('#hp'),'64')
  await p.waitForSelector('#skill.charged',{timeout:15000})
  await p.locator('#skill').dblclick({delay:35})
  await waitFor(q,'hp','19')
  assert.equal(await p.locator('#skill.charged').count(),0)
  assert.equal(traffic.get(q).filter(r=>r.action==='ultimate').length,1)
  console.log('Shared world, normal hit, skill lockout and double click OK')
  await p.waitForTimeout(840)
  await p.keyboard.down('d');await p.waitForTimeout(750);await p.keyboard.up('d')
  await p.keyboard.press('k')
  await waitFor(q,'hp','0');await q.waitForSelector('#ko')
  await waitFor(q,'hp','100')
  assert.ok(traffic.get(q).some(e=>e.hits?.some(h=>h.ko)))
  console.log('KO, knockback, respawn and keyboard OK')
  const cdp=await p.context().newCDPSession(p)
  const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const center=async(id,n)=>{
    const r=await p.locator(id).boundingBox()
    return {x:r.x+r.width/2,y:r.y+r.height/2,id:n}
  }
  const a=await center('#pad',1),j=await center('#jump',2)
  const originalX=await p.textContent('#x')
  await touch('touchStart',[a])
  a.y-=34
  await touch('touchMove',[a])
  await p.waitForTimeout(200)
  assert.equal(await p.textContent('#x'),originalX)
  assert.equal(await p.textContent('#y'),'0')
  a.x-=34
  await touch('touchMove',[a])
  await p.waitForTimeout(250)
  assert.ok(Number(await p.textContent('#x'))<Number(originalX))
  assert.equal(await p.textContent('#y'),'0')
  await touch('touchStart',[a,j])
  await waitFor(p,'y','3')
  await touch('touchEnd',[])
  await waitFor(p,'y','0')
  assert.ok(traffic.get(q).some(r=>r.action==='jump'&&r.players[0].mx<0))
  assert.ok(traffic.get(q).some(r=>r.action==='move'&&r.players[0].mx===0&&r.players[0].y>0))
  const landedX=await p.textContent('#x')
  await p.keyboard.down('ArrowDown');await p.keyboard.down('s')
  await p.waitForTimeout(420)
  await p.keyboard.up('ArrowDown');await p.keyboard.up('s')
  assert.equal(await p.textContent('#y'),'0')
  assert.equal(await p.textContent('#x'),landedX)
  assert.ok(traffic.get(q).every(r=>!r.players||r.players.every(p=>p.y>=0)))
  console.log('Dodge, horizontal joystick, two-finger jump, ground and release OK')
  await p.tap('#settings');await p.tap('#leave')
  await waitFor(q,'online','1');await p.waitForSelector('#play')
  await p.tap('#play');await waitFor(q,'online','2')
  const tab=await p.context().newPage();observe(tab)
  await tab.goto(base);await tab.waitForSelector('#arena')
  await p.waitForSelector('#lobby');await waitFor(tab,'online','2')
  await tab.tap('#settings');await tab.tap('#leave')
  await tab.tap('#logout');await tab.waitForSelector('#login')
  await waitFor(q,'online','1');await q.reload();await q.waitForSelector('#arena')
  assert.deepEqual(errors,[])
  console.log('Lobby, rejoin, replacement tab, logout and reload OK')
}finally{await browser?.close();server.kill()}
