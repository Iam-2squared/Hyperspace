import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RUN,LEAP,APEX,STRIDE,CHARGE,SKILL,REVIVE,DASH,BURST,weapons,ultimate,
  createFighter,pose,steer,dash,equip,begin,strike,validCommand,distance,launch,contact,impact,shotX
} from '../src/battle.js'
import {Fleet} from '../server/fleet.js'
import worker,{displayName} from '../server/worker.js'
import {testEnv} from '../tools/mock.mjs'
import {readFileSync} from 'node:fs'

const start=1700000000000
function setup(){
  const p=createFighter('1','先手',[],start),q=createFighter('2','後手',[p],start)
  return {p,q}
}
test('X is unbounded in both directions and the floor is Y=0',()=>{
  for(const dir of [-1,1]){
    const {p}=setup()
    p.x=dir*543210987;p.y=-988776655
    steer(p,dir,start)
    const after=pose(p,start+1000)
    assert.equal(after.x,p.x+dir*RUN)
    assert.equal(after.y,0)
    assert.equal(distance(p,after),RUN)
  }
})
test('a shared line of spawns stays grounded even when the first player is jumping',()=>{
  const {p}=setup(),line=[p]
  begin(p,'jump',[],start)
  for(let i=2;i<=20;i++){
    const next=createFighter(String(i),'剣士',line,start+LEAP/2)
    assert.equal(next.y,0)
    assert.ok(line.every(o=>distance(o,next)>58))
    line.push(next)
  }
  assert.ok(line.some(q=>q.x<0)&&line.some(q=>q.x>0))
})
test('unrefreshed movement stops, split integration has no drift',()=>{
  const {p}=setup()
  steer(p,-1,start)
  const end=pose(p,start+20000)
  assert.equal(end.x,-STRIDE*RUN/1000)
  assert.equal(end.mx,0)
  assert.equal(pose(pose(p,start+1000),start+20000).x,end.x)
})
test('the server ignores fabricated stats, unknown actions and invalid directions',()=>{
  for(const m of [{a:'move',x:-9},{a:'move',x:'1'},{a:'health'},{a:'move',x:NaN},{a:'constructor'}])
    assert.equal(validCommand({n:1,...m}),false)
  assert.equal(validCommand({a:'move',n:1,x:.8,y:.9}),false)
  assert.equal(validCommand({a:'move',n:1,x:.8,y:-1}),false)
  assert.equal(validCommand({a:'move',n:1,x:.8}),true)
  assert.equal(validCommand({n:1,a:'attack'}),true)
  assert.equal(validCommand({n:-2,a:'attack'}),false)
})
test('three sword cuts form a combo but a tap cannot hit twice',()=>{
  const {p,q}=setup()
  for(let i=0;i<3;i++){
    const t=start+i*330
    assert.ok(begin(p,'attack',[q],t))
    strike(p,[q],t)
    assert.ok(!begin(p,'attack',[q],t+15))
  }
  assert.equal(q.hp,58)
  assert.equal(p.swing.combo,2)
  assert.equal(p.goldAt,start+CHARGE-3000)
})
test('normal attacks respect range, direction and jump height',()=>{
  for(const change of [{x:250},{x:-30},{leap:start}]){
    const {p,q}=setup()
    const now=start+LEAP/2
    steer(p,1,start)
    const attacker=pose(p,now),victim=pose(Object.assign(q,change),now)
    assert.ok(begin(attacker,'attack',[victim],now))
    assert.equal(strike(attacker,[victim],now).length,0)
  }
})
test('jump height stays nonnegative and lands precisely even after a pause',()=>{
  const {p}=setup()
  assert.ok(begin(p,'jump',[],start))
  assert.ok(!begin(p,'jump',[],start+300))
  assert.equal(pose(p,start).y,0)
  for(let i=1;i<LEAP;i++){
    const h=pose(p,start+i).y
    assert.ok(h>0&&h<=APEX)
  }
  assert.equal(pose(p,start+LEAP/2).y,APEX)
  assert.equal(pose(p,start+LEAP).y,0)
  assert.equal(pose(p,start+86400000).y,0)
  assert.ok(begin(p,'jump',[],start+LEAP))
})
test('airborne sword dash, knockback, knockout and revival stay on the same XY plane',()=>{
  const {p,q}=setup(),now=start+LEAP/2
  begin(p,'jump',[],start);begin(q,'jump',[],start)
  const a=pose(p,now),b=pose(q,now)
  b.hp=1
  assert.ok(dash(a,1,now))
  assert.ok(begin(a,'attack',[b],now))
  assert.equal(strike(a,[b],now)[0].ko,true)
  for(let i=0;i<=REVIVE;i+=10){
    const y=pose(p,now+i).y
    assert.equal(pose(a,now+i).y,y)
    assert.equal(pose(b,now+i).y,y)
    assert.ok(y>=0)
  }
  const alive=pose(b,now+REVIVE)
  assert.equal(alive.hp,100)
  assert.equal(alive.y,0)
  assert.ok(distance(pose(a,now+REVIVE),alive)>58)
})
test('double-tap dash is immediate, bounded and independent from the skill cooldown',()=>{
  const {p}=setup()
  assert.equal(dash(p,4,start),false)
  assert.ok(dash(p,-1,start))
  assert.ok(pose(p,start+50).x<-80)
  assert.equal(pose(p,start+BURST).x,-104)
  assert.ok(!dash(p,1,start+DASH-1))
  assert.ok(begin(p,'skill',[],start+40))
  const after=pose(p,start+DASH)
  assert.ok(dash(after,1,start+DASH))
  assert.equal(pose(after,start+DASH+BURST).x,0)
})
test('each weapon has its own normal attack, with one shared recovery across swaps',()=>{
  for(const [key,dist,dmg] of [['sword',95,12],['dual',73,8],['spear',141,16],['bow',410,10]]){
    const {p,q}=setup()
    q.x=dist
    assert.ok(equip(p,key))
    assert.ok(begin(p,'attack',[q],start))
    assert.equal(p.ready,start+weapons[key].attack.delay)
    assert.ok(equip(p,'dual'))
    assert.equal(begin(p,'attack',[q],start+15),false)
    assert.equal(p.swing.weapon,key)
    if(key==='bow'){
      const s=launch(p,3)
      assert.equal(strike(p,[q],start).length,0)
      const t=contact(s,q,start)
      assert.ok(t>start+300&&t<s.end)
      assert.equal(impact(p,q,[q],t,s,true).amount,dmg)
    }else{
      assert.equal(launch(p,3),null)
      assert.equal(strike(p,[q],start)[0].amount,dmg)
    }
    assert.equal(q.hp,100-dmg)
  }
  assert.ok(weapons.dual.attack.delay<weapons.sword.attack.delay)
  assert.ok(weapons.spear.attack.reach>weapons.sword.attack.reach)
  assert.ok(weapons.bow.attack.reach>weapons.spear.attack.reach)
  for(const weapon of [undefined,'admin','__proto__','constructor',1,[]])
    assert.equal(validCommand({a:'equip',n:1,weapon}),false)
  assert.equal(validCommand({a:'dash',n:2,x:1.4}),false)
})
test('every skill flies in the chosen direction and keeps its weapon on swap',()=>{
  for(const key of Object.keys(weapons))for(const side of [1,-1]){
    const {p,q}=setup()
    q.x=side*286
    equip(p,key)
    assert.ok(begin(p,'skill',[q],start))
    const s=launch(p,5),d=weapons[key].skill
    assert.equal(strike(p,[q],start).length,0)
    assert.equal(q.hp,100)
    assert.equal(shotX(s,start),0)
    assert.equal(shotX(s,s.end),side*d.reach)
    assert.equal(s.face,side)
    assert.equal(pose(p,start+SKILL).x,0)
    equip(p,key==='bow'?'sword':'bow')
    const t=contact(s,q,start)
    assert.ok(t>start+120&&t<s.end)
    assert.equal(contact(s,{...q,x:side*(d.reach+35)},start),Infinity)
    assert.equal(contact(s,{...q,x:-q.x},start),Infinity)
    assert.equal(impact(p,q,[q],t,s,true).amount,d.damage)
    assert.equal(q.hp,100-d.damage)
    assert.equal(p.goldAt,start+CHARGE-1000)
    assert.ok(!begin(p,'skill',[q],start+SKILL-1))
    assert.ok(begin(p,'skill',[q],start+SKILL))
  }
})
test('shots can be dodged after launch, or hit a moving target at the new time',()=>{
  const {p,q}=setup()
  q.x=270
  begin(p,'skill',[q],start)
  const s=launch(p,1),initial=contact(s,q,start)
  const air=pose(q,start+110)
  begin(air,'jump',[],start+110)
  assert.equal(contact(s,air,start+110),Infinity)
  const moving=pose(q,start+110)
  steer(moving,1,start+110)
  assert.ok(contact(s,moving,start+110)>initial&&contact(s,moving,start+110)<s.end)
  dash(moving,-1,start+110)
  assert.ok(contact(s,moving,start+110)<initial)
  const up=pose(p,start+SKILL)
  begin(up,'jump',[],up.t)
  const apex=pose(up,up.t+LEAP/2)
  begin(apex,'skill',[],apex.t)
  assert.equal(contact(launch(apex,2),q,apex.t),Infinity)
})
test('ultimate charges in real time, hits in all directions, and consumes the gauge once',()=>{
  const {p,q}=setup()
  const other={...q,id:'3',x:-190},far={...q,id:'4',x:ultimate.reach+1},all=[q,other,far]
  const t=start+CHARGE
  assert.ok(!begin(p,'ultimate',all,t-1))
  assert.ok(begin(p,'ultimate',all,t))
  assert.deepEqual(strike(p,all,t).map(x=>x.id),['2','3'])
  assert.equal(q.hp,55);assert.equal(far.hp,100)
  assert.ok(!begin(p,'ultimate',all,t+SKILL))
  assert.equal(p.goldAt,t+CHARGE)
})
test('knockout, re-entry protection and early end of shield on attack',()=>{
  const {p,q}=setup();q.hp=1
  begin(p,'attack',[q],start);strike(p,[q],start)
  assert.equal(p.score,1);assert.equal(q.hp,0)
  assert.equal(pose(q,start+REVIVE-1).hp,0)
  assert.equal(begin(q,'jump',[],start+800),false)
  const alive=pose(q,start+REVIVE)
  assert.equal(alive.hp,100)
  assert.equal(strike(p,[alive],start+REVIVE).length,0)
  assert.ok(begin(alive,'attack',[p],start+REVIVE))
  assert.equal(alive.safe,0)
})
function party(count){
  const sockets=new Set()
  const room=new Fleet({getWebSockets:()=>sockets,acceptWebSocket:ws=>sockets.add(ws)})
  const clients=Array.from({length:count},(_,i)=>{
    const ws={out:[],readyState:1,serializeAttachment(v){this.info=structuredClone(v)},
      deserializeAttachment(){return structuredClone(this.info)},send(s){this.out.push(JSON.parse(s))}}
    room.join(ws,{tag:'player-'+i,name:'剣士 '+i,until:Date.now()+25000})
    return ws
  })
  const send=(ws,a,x={})=>room.webSocketMessage(ws,JSON.stringify({a,n:ws.info.last+1,...x}))
  return {room,clients,send}
}
test('room settles a piercing hit once per target and charges once, even on a late wake',()=>{
  const {room,clients:[a,b,c],send}=party(3)
  c.info.p.x=344
  send(a,'skill')
  const s=b.out.at(-1).shot
  assert.equal(b.info.p.hp,100)
  assert.equal(c.info.p.hp,100)
  send(a,'equip',{weapon:'bow'})
  room.advance(s.end+300)
  assert.equal(a.info.p.weapon,'bow')
  assert.equal(a.info.p.goldAt,a.out[0].t+CHARGE-1000)
  assert.equal(b.info.p.hp,76)
  assert.equal(c.info.p.hp,76)
  assert.equal(c.out.filter(m=>m.action==='impact').length,2)
  assert.ok(c.out.filter(m=>m.action==='impact').every(m=>m.t>s.t&&!m.ack))
  assert.equal(room.flights.size,0)
  assert.equal(room.timer,null)
})
test('a normal arrow stops at the first contact, including simultaneous targets',()=>{
  const {room,clients:[a,b,c],send}=party(3)
  c.info.p.x=b.info.p.x
  send(a,'equip',{weapon:'bow'})
  send(a,'attack')
  const s=b.out.at(-1).shot
  room.advance(s.end)
  assert.equal(b.info.p.hp+c.info.p.hp,190)
  assert.equal(c.out.at(-1).stop,s.id)
  assert.equal(room.flights.size,0)
})
test('room reschedules a pending hit after a jump and can interrupt a flight on leave',()=>{
  const {room,clients:[a,b],send}=party(2)
  b.info.p.x=260
  send(a,'skill')
  const s=b.out.at(-1).shot
  assert.equal(room.next.victim,b.info.p.id)
  send(b,'jump')
  assert.equal(room.next.victim,undefined)
  a.readyState=3
  room.webSocketClose(a,1000)
  room.advance(s.end+1)
  assert.equal(b.info.p.hp,100)
  assert.equal(room.flights.size,0)
  assert.equal(room.timer,null)
})
test('a solo practice target takes projectile damage without granting a KO or moving',()=>{
  const {room,clients:[a],send}=party(1)
  send(a,'practice')
  a.info.target.hp=8
  send(a,'skill')
  const s=a.out.at(-1).shot
  room.advance(s.end+1)
  assert.equal(a.info.p.score,0)
  assert.equal(a.info.target.hp,0)
  assert.equal(pose(a.info.target,s.end+REVIVE).x,82)
})
test('socket state survives room hibernation and strips account identifiers',()=>{
  const sockets=new Set()
  const ctx={getWebSockets:()=>sockets,acceptWebSocket:ws=>sockets.add(ws)}
  const room=new Fleet(ctx)
  const socket=()=>({out:[],readyState:1,serializeAttachment(v){this.info=structuredClone(v)},deserializeAttachment(){return structuredClone(this.info)},send(s){this.out.push(JSON.parse(s))},close(c){this.code=c;this.readyState=3}})
  const a=socket(),b=socket()
  const user={tag:'secret-account-tag',name:'甲',until:Date.now()+9000}
  room.join(a,user);room.join(b,{...user,name:'乙',tag:'abcdef'})
  const restored=new Fleet(ctx)
  restored.webSocketMessage(a,JSON.stringify({a:'attack',n:1,x:999999,hp:999}))
  assert.equal(b.info.p.hp,88)
  assert.equal(a.info.p.x,0);assert.equal(a.info.p.hp,100)
  restored.webSocketMessage(a,JSON.stringify({a:'move',n:2,x:1,y:-1}))
  assert.equal(a.info.p.mx,0)
  assert.equal(a.info.p.y,0)
  assert.equal(a.info.last,1)
  assert.equal(JSON.stringify(b.out).includes(user.tag),false)
  const c=socket()
  restored.join(c,user)
  assert.equal(a.code,4002);assert.equal(c.info.p.id,a.info.p.id)
  assert.equal(c.out[0].players.length,2)
})
test('signed-out, foreign-origin and old game routes stay closed',async()=>{
  const env=testEnv(),base='https://example.test'
  const get=(url,headers={})=>worker.fetch(new Request(base+url,{headers}),env)
  assert.equal((await get('/api/world',{Upgrade:'websocket',Origin:base})).status,401)
  assert.equal((await get('/api/world',{Upgrade:'websocket',Origin:'https://other.test'})).status,403)
  for(const path of ['start','split','finish','explore','ranking','fleet'])assert.equal((await get('/api/'+path)).status,404)
})
test('KGS-only session, shared room name and no PIN in response',async()=>{
  const env=testEnv(),base='https://example.test'
  const auth=await worker.fetch(new Request(base+'/api/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({attendanceNumber:1,accountPin:'0000',cohortCode:'202612',attemptId:'X'.repeat(43)})}),env)
  assert.equal(auth.status,200)
  assert.deepEqual(Object.keys(await auth.json()),['name'])
  const Cookie=auth.headers.get('Set-Cookie')
  assert.match(Cookie,/Secure; HttpOnly; SameSite=Strict/)
  env.FLEET={getByName(name){
    assert.equal(name,'stick-battle-global')
    return {fetch:r=>Response.json(JSON.parse(decodeURIComponent(r.headers.get('X-Crew'))))}
  }}
  const response=await worker.fetch(new Request(base+'/api/world',{headers:{Upgrade:'websocket',Origin:base,Cookie}}),env)
  const player=await response.json()
  assert.equal(player.name,'テスト剣士 1')
  assert.deepEqual(Object.keys(player).sort(),['name','tag','until'])
})
test('display name strips controls and never uses attendance number as a fallback',()=>{
  assert.equal(displayName({displayName:'  剣\u0000士  '}),'剣士')
  assert.equal(displayName({displayName:'11期・1番'}),'剣士')
})
test('all interactive IDs are unique and icon references resolve',()=>{
  const html=readFileSync('public/index.html','utf8')
  const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
  assert.equal(new Set(ids).size,ids.length)
  for(const m of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]))
})
