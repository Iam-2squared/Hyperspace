import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RUN,LEAP,APEX,STRIDE,CHARGE,SKILL,REVIVE,DASH,BURST,weapons,ultimate,
  RUSH_CD,TAP_WINDOW,WINDUP,HALF,FULL,rush,focus,drop,chargeLevel,
  createFighter,pose,steer,dash,equip,begin,strike,validCommand,distance,launch,contact,impact,shotX
} from '../src/battle.js'
import {Fleet} from '../server/fleet.js'
import {BLOCK,CELL,BODY,RADIUS,EDGE,inside,tileKey,openSpot,nextHour} from '../src/terrain.js'
import {standings,edgeNames} from '../src/overview.js'
import {movementClock,world} from '../src/world.js'
import worker,{displayName} from '../server/worker.js'
import {testEnv} from '../tools/mock.mjs'
import {readFileSync} from 'node:fs'

const start=1700000000000
function setup(){
  const p=createFighter('1','先手',[],start),q=createFighter('2','後手',[p],start)
  return {p,q}
}
test('world bounds apply to both directions, dashes, airborne hits and shots',()=>{
  assert.equal(EDGE,300*CELL)
  for(const dir of [-1,1]){
    const {p}=setup()
    p.x=dir*(EDGE-5);p.y=-988776655
    steer(p,dir,start)
    dash(p,dir,start)
    const after=pose(p,start+1000)
    assert.equal(after.x,dir*EDGE)
    assert.equal(after.y,0)
    assert.ok(begin(p,'skill',[],start))
    const s=launch(p,1)
    assert.equal(shotX(s,s.end),dir*EDGE)
    after.y=EDGE-5
    assert.ok(begin(after,'jump',[],after.t))
    const high=pose(after,after.t+12)
    assert.ok(high.y<=EDGE)
    assert.ok(high.vy<=0)
    assert.equal(pose(high,high.t+30000).y,0)
    const next=createFighter('other','Z',[after],after.t)
    assert.ok(Math.abs(next.x)<=EDGE)
  }
  for(const [i,j,expected] of [[-151,0,false],[-150,0,true],[149,149,true],[150,0,false],[0,150,false]])
    assert.equal(validCommand({n:1,a:'build',i,j}),expected)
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
  for(const change of [{x:250},{x:-30},{x:140}]){
    const {p,q}=setup()
    const now=start+LEAP/2
    steer(p,1,start)
    if(change.x===140)begin(q,'jump',[],start)
    const attacker=pose(p,now),victim=pose(Object.assign(q,change),now)
    assert.ok(begin(attacker,'attack',[victim],now))
    assert.equal(strike(attacker,[victim],now).length,0)
  }
})
test('jump height stays nonnegative and lands precisely even after a pause',()=>{
  const {p}=setup()
  assert.ok(begin(p,'jump',[],start))
  assert.equal(pose(p,start).y,0)
  for(let i=1;i<LEAP;i++){
    const h=pose(p,start+i).y
    assert.ok(h>0&&h<=APEX)
  }
  assert.ok(Math.abs(pose(p,start+LEAP/2).y-APEX)<1e-7)
  assert.equal(pose(p,start+LEAP).y,0)
  assert.equal(pose(p,start+86400000).y,0)
  assert.ok(begin(pose(p,start+LEAP),'jump',[],start+LEAP))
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
    assert.ok(Math.abs(pose(a,now+i).y-y)<1e-7)
    assert.ok(Math.abs(pose(b,now+i).y-y)<1e-7)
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
  for(const [key,dist,dmg] of [['sword',95,12],['dual',73,8],['spear',141,16],['bow',410,10],
      ['axe',109,20],['hammer',94,25],['star',260,7],['staff',354,15]]){
    const {p,q}=setup()
    q.x=dist
    assert.ok(equip(p,key))
    assert.ok(begin(p,'attack',[q],start))
    assert.equal(p.ready,start+weapons[key].attack.delay)
    assert.ok(equip(p,'dual'))
    assert.equal(begin(p,'attack',[q],start+15),false)
    assert.equal(p.swing.weapon,key)
    if(weapons[key].attack.speed){
      const s=launch(p,3)
      assert.equal(strike(p,[q],start).length,0)
      const t=contact(s,q,start)
      assert.ok(t>start+150&&t<s.end)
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

const board=(...points)=>new Map(points.map(([i,j])=>[tileKey(i,j),{i,j,hp:2}]))
test('two jumps share a continuous arc, and ground contact restores both jumps',()=>{
  const {p}=setup()
  begin(p,'jump',[],start)
  const second=pose(p,start+LEAP/2)
  const y=second.y
  assert.ok(begin(second,'jump',[],second.t))
  assert.equal(second.y,y)
  assert.equal(second.jumps,2)
  assert.equal(begin(second,'jump',[],second.t+1),false)
  const peak=pose(second,start+LEAP)
  assert.ok(Math.abs(peak.y-2*APEX)<1e-6)
  assert.equal(begin(peak,'jump',[],peak.t),false)
  const floor=pose(peak,start+1300)
  assert.ok(floor.grounded)
  assert.equal(floor.jumps,0)
  assert.ok(begin(floor,'jump',[],floor.t))
})
test('a 2x2 block stops a dash in either direction but can be jumped onto and walked off',()=>{
  assert.equal(BLOCK,2*CELL)
  for(const side of [1,-1]){
    const tiles=board([side>0?1:-2,0]),{p}=setup()
    dash(p,side,start)
    const wall=pose(p,start+200,tiles)
    assert.equal(wall.x,side*(BLOCK-RADIUS))
    assert.equal(wall.y,0)
    assert.ok(begin(wall,'jump',[],wall.t))
    steer(wall,side,wall.t)
    const above=pose(wall,wall.t+175,tiles)
    steer(above,0,above.t)
    const top=pose(above,wall.t+500,tiles)
    assert.ok(top.grounded)
    assert.equal(top.jumps,0)
    assert.equal(top.y,BLOCK)
    assert.ok(!inside(tiles,top.x,top.y))
    const again={...top}
    assert.ok(begin(again,'jump',[],again.t))
    assert.ok(pose(again,again.t+200,tiles).y>BLOCK+120)
    steer(top,side,top.t)
    const drop=pose(top,top.t+185,tiles)
    assert.ok(drop.y>0&&drop.y<BLOCK&&!drop.grounded)
    assert.equal(pose(drop,top.t+500,tiles).y,0)
  }
})
test('stacked blocks catch a falling player, and removing the top drops them by one level',()=>{
  const {p}=setup(),tiles=board([0,0],[0,1],[0,2])
  Object.assign(p,{x:32,y:390,vy:-1.2,grounded:false,jumps:2})
  const top=pose(p,start+500,tiles)
  assert.equal(top.y,3*BLOCK)
  tiles.delete('0,2')
  const lower=pose(top,top.t+500,tiles)
  assert.equal(lower.y,2*BLOCK)
  assert.ok(lower.grounded)
  tiles.clear()
  assert.equal(pose(lower,lower.t+600,tiles).y,0)
})
test('a ceiling stops upward motion and a player can never spawn inside a block',()=>{
  const {p}=setup(),tiles=board([0,2],[-1,2])
  begin(p,'jump',[],start)
  const head=pose(p,start+64,tiles)
  assert.ok(head.y<=2*BLOCK-BODY)
  assert.ok(head.vy<=0)
  assert.equal(pose(p,start+500,tiles).y,0)
  const floor=board([0,0],[-1,0],[1,0],[2,0],[-2,0])
  const q=createFighter('5','剣士',[],start,floor)
  assert.ok(!inside(floor,q.x,q.y))
  q.hp=0;q.revive=start+10;q.home={x:0,face:1}
  const back=pose(q,q.revive,floor)
  assert.ok(!inside(floor,back.x,back.y))
})
test('building is shared, rejects overlaps or fabricated positions and takes two taps to break',()=>{
  const {room,clients:[a,b],send}=party(2)
  for(const m of [{i:0,j:-1},{i:1.5,j:2},{i:'1',j:0},{i:100,j:Infinity}]){
    assert.equal(validCommand({a:'build',n:1,...m}),false)
  }
  for(const i of [-1,0,1,135000])send(a,'build',{i,j:0})
  assert.equal(room.tiles.size,0)
  const cell={i:-2,j:0}
  send(a,'build',{...cell,hp:999})
  assert.deepEqual(b.out.at(-1).tiles,[{...cell,hp:2}])
  send(b,'chip',cell)
  assert.equal(a.out.at(-1).tiles[0].hp,1)
  send(a,'build',cell)
  assert.equal(room.tiles.get('-2,0').hp,1)
  send(b,'chip',cell)
  assert.equal(a.out.at(-1).tiles[0].hp,0)
  assert.equal(room.tiles.size,0)
})
test('a shared floor is rebased at destruction, never retroactively dropped',()=>{
  const {room,clients:[a,b],send}=party(2)
  send(a,'build',{i:2,j:0})
  Object.assign(b.info.p,{x:160,y:BLOCK,t:Date.now()-2000,grounded:true})
  send(a,'chip',{i:2,j:0})
  send(a,'chip',{i:2,j:0})
  assert.equal(b.info.p.y,BLOCK)
  assert.ok(!b.info.p.grounded)
  assert.ok(pose(b.info.p,b.info.p.t+65,room.tiles).y>0)
  assert.equal(pose(b.info.p,b.info.p.t+250,room.tiles).y,0)
})
test('melee attacks damage cover instead of a player behind it',()=>{
  const {room,clients:[a,b],send}=party(2)
  b.info.p.x=141
  send(a,'build',{i:1,j:0})
  send(a,'equip',{weapon:'spear'})
  send(a,'attack')
  assert.equal(b.info.p.hp,100)
  assert.equal(room.tiles.get('1,0').hp,1)
  a.info.p.ready=0
  send(a,'attack')
  assert.equal(room.tiles.size,0)
  assert.equal(b.info.p.hp,100)
})
test('a fighter standing on a platform can only be hit by a projectile at their height',()=>{
  const {p,q}=setup(),tiles=board([1,0])
  q.y=BLOCK
  assert.ok(begin(p,'skill',[q],start))
  const shot=launch(p,1)
  assert.equal(contact(shot,q,start,tiles),Infinity)
  const high={...shot,y:BLOCK}
  const at=contact(high,q,start,tiles)
  assert.ok(at>start&&at<shot.end)
  assert.equal(contact(high,{...q,y:0,x:180},start,tiles),Infinity)
})
test('a new wall intercepts a shot already in flight, with one skill or two arrows to break it',()=>{
  for(const kind of ['attack','skill']){
    const {room,clients:[a,b],send}=party(2)
    b.info.p.x=300
    send(a,'equip',{weapon:'bow'})
    send(a,kind)
    const shot=b.out.at(-1).shot
    send(b,'build',{i:2,j:0})
    room.advance(shot.end+1)
    assert.equal(room.tiles.get('2,0')?.hp||0,kind==='attack'?1:0)
    assert.equal(b.info.p.hp,100)
    assert.equal(b.out.at(-1).stop,shot.id)
    assert.equal(room.flights.size,0)
  }
})
function persistence(rows=[]){
  const store=new Map(rows),writes=[],alarms=[]
  let alarm=null
  async function load(){
    let loaded
    const sockets=new Set()
    const ctx={storage:{
      list:async()=>structuredClone(store),
      getAlarm:async()=>alarm,
      setAlarm(at){alarm=at;alarms.push(at)},
      deleteAlarm(){alarm=null},
      put(obj){for(const [k,v] of Object.entries(obj)){writes.push(k);store.set(k,structuredClone(v))}},
      delete(keys){for(const k of keys){store.delete(k);writes.push(k)}}},
      blockConcurrencyWhile:fn=>{loaded=fn()},getWebSockets:()=>sockets,acceptWebSocket:ws=>sockets.add(ws)}
    const room=new Fleet(ctx)
    await loaded
    return room
  }
  return {store,writes,load,alarms,get alarm(){return alarm}}
}
test('room persists tiles across hibernation and restores the damaged state on join',async t=>{
  t.mock.method(Date,'now',()=>start)
  const {store,load}=persistence()
  const room=await load()
  const p=createFighter('t','T',[],start)
  const ws={out:[],serializeAttachment(){},send(m){this.out.push(JSON.parse(m))}}
  const b={i:4,j:5,hp:2}
  room.updateTiles([b],[],{},start)
  room.updateTiles([{...b,hp:1}],[],{},start)
  room.store.flush()
  const restored=await load()
  restored.join(ws,{tag:'x',name:p.name,until:Date.now()+20000})
  assert.deepEqual(ws.out[0].tiles,[{...b,hp:1}])
  restored.updateTiles([{...b,hp:0}],[],{},start+2)
  restored.store.flush()
  assert.equal(store.size,0)
})
test('movement clock never goes backward or makes a large adjustment in a single frame',()=>{
  let time=0
  const clock=movementClock(()=>time)
  clock.reset(start)
  let prev=clock.now()
  for(let frame=0;frame<200;frame++){
    time+=16
    if(frame%30===0)clock.pong(start+time+(frame%60?260:-220),92,false)
    const current=clock.now()
    assert.ok(current-prev>15&&current-prev<17)
    prev=current
  }
})
test('a delayed acknowledgement does not rewind local jumps, including the second jump',t=>{
  let time=0,ws
  t.mock.method(performance,'now',()=>time)
  const original=globalThis.WebSocket
  globalThis.location={href:'https://example.test/'}
  globalThis.WebSocket=class{
    constructor(){ws=this;this.readyState=1}
    send(){}
    close(){}
  }
  const room=world({ready(){},count(){}})
  t.after(()=>{room.close();globalThis.WebSocket=original;delete globalThis.location})
  room.open()
  const emit=msg=>ws.onmessage({data:JSON.stringify(msg)})
  const {p}=setup()
  emit({op:'ready',id:p.id,players:[p],t:start,until:start+100000})
  time=120
  emit({op:'pong',t:start+60})
  let actor=p
  for(let n=1;n<=2;n++){
    room.input('jump')
    const launchTime=room.now()
    actor=pose(actor,launchTime+16)
    begin(actor,'jump',[],actor.t)
    time+=120
    const y=room.frames(room.now())[0].y
    emit({op:'update',players:[actor],by:p.id,action:'jump',ack:n,t:actor.t})
    assert.ok(Math.abs(room.frames(room.now())[0].y-y)<.01)
    time+=16
    assert.ok(room.frames(room.now())[0].y>y)
    time+=86
  }
  time+=800
  assert.equal(room.frames(room.now())[0].y,0)
})

test('the builder can remove their own platform immediately, including underfoot',()=>{
  const {room,clients:[a,b],send}=party(2)
  const tile={i:-2,j:0}
  send(a,'build',tile)
  Object.assign(a.info.p,{x:-96,y:BLOCK,grounded:true})
  send(a,'chip',tile)
  assert.equal(room.tiles.size,0)
  assert.equal(b.out.at(-1).tiles[0].hp,0)
  assert.ok(!a.info.p.grounded)
  assert.equal(pose(a.info.p,a.info.p.t+300,room.tiles).y,0)
  send(b,'build',{i:3,j:0})
  send(a,'chip',{i:3,j:0,mine:true,tag:b.info.tag})
  assert.equal(room.tiles.get('3,0').hp,1)
  assert.ok(!JSON.stringify(a.out).includes(b.info.tag))
})
test('the hammer breaks a full-health wall with one normal attack',()=>{
  const {room,clients:[a],send}=party(1)
  send(a,'build',{i:1,j:0})
  send(a,'equip',{weapon:'hammer'})
  send(a,'attack')
  assert.equal(room.tiles.size,0)
})
test('server-side attack hold follows weapon recovery, stops on release and expires without renewal',()=>{
  for(const mode of ['release','expire','leave']){
    const {room,clients:[a],send}=party(1)
    send(a,'equip',{weapon:'dual'})
    send(a,'attack',{hold:true})
    const t=a.info.p.t
    room.advance(t+540)
    const chain=a.out.filter(m=>m.action==='attack')
    assert.equal(chain.length,5)
    assert.equal(chain[1].t-chain[0].t,weapons.dual.attack.delay)
    assert.ok(chain.slice(1).every(m=>m.auto&&!m.ack))
    if(mode==='release')send(a,'release')
    if(mode==='leave'){a.readyState=3;room.webSocketClose(a,1000)}
    room.advance(t+STRIDE+1000)
    assert.equal(room.holds.size,0)
    assert.equal(room.timer,null)
    assert.ok(a.out.at(-1).t<t+STRIDE)
    assert.equal(a.out.filter(m=>m.action==='attack').length>5,mode==='expire')
  }
})
test('a repeated bow shot stays subject to the normal projectile and collision rules',()=>{
  const {room,clients:[a,b],send}=party(2)
  send(a,'equip',{weapon:'bow'})
  send(a,'attack',{hold:true})
  room.advance(a.info.p.t+330)
  assert.equal(b.info.p.hp,80)
  send(a,'release')
  assert.equal(room.timer,null)
})
test('constant floor movement cannot cross walls, even after several seconds with no new inputs',()=>{
  for(const side of [-1,1]){
    const {p}=setup()
    const tiles=board([side===1?14:-15,1])
    steer(p,side,start)
    const end=pose(p,start+STRIDE+1000,tiles)
    assert.equal(end.x,side*(BLOCK*14-RADIUS))
    assert.equal(end.mx,0)
  }
  const floor=board(...Array.from({length:300},(_,i)=>[i-150,0]))
  assert.deepEqual(openSpot(floor,0),{x:0,y:BLOCK})
})
test('storage batches edits in the same region and skips net-zero construction',async t=>{
  t.mock.method(Date,'now',()=>start)
  const {store,load,writes}=persistence()
  const room=await load()
  for(let i=1;i<=12;i++)room.store.apply([{i,j:1,hp:2}],'builder')
  assert.equal(room.tiles.size,12)
  assert.equal(writes.length,0)
  room.store.flush()
  assert.deepEqual(writes,['block:r:0,0','terrainUntil'])
  assert.equal(store.size,2)
  assert.equal(store.get('terrainUntil'),nextHour(start))
  room.store.apply([{i:13,j:0,hp:2}],'builder')
  room.store.apply([{i:13,j:0,hp:0}])
  room.store.flush()
  assert.equal(writes.length,2)
  const restored=await load()
  assert.equal(restored.tiles.size,12)
  assert.equal(restored.store.owners.get('5,1'),'builder')
  const ws={out:[],readyState:1,serializeAttachment(v){this.info=structuredClone(v)},
    deserializeAttachment(){return structuredClone(this.info)},send(s){this.out.push(JSON.parse(s))}}
  restored.join(ws,{name:'大工',tag:'builder',until:Date.now()+30000})
  assert.ok(ws.out[0].tiles.every(tile=>tile.mine))
  assert.ok(!JSON.stringify(ws.out[0]).includes('builder'))
  restored.webSocketMessage(ws,JSON.stringify({n:1,a:'chip',i:5,j:1}))
  assert.ok(!restored.tiles.has('5,1'))
  ws.readyState=3
  restored.webSocketClose(ws,1000)
  assert.equal(writes.length,3)
  assert.equal(restored.store.timer,null)
  assert.equal((await load()).tiles.size,11)
})
test('legacy blocks stay intact across packing and out-of-bounds rows are not erased',async()=>{
  const old=[[2,1],[3,1],[150,0]].map(([i,j])=>['block:'+tileKey(i,j),{i,j,hp:2}])
  const {load,store}=persistence(old)
  const room=await load()
  assert.equal(room.tiles.size,2)
  const change=room.edit({x:0,y:0,hp:100},[],{a:'chip',i:2,j:1},'builder')
  assert.equal(change.hp,0)
  room.store.apply([change]);room.store.flush()
  assert.ok(store.has('block:150,0'))
  assert.ok(!store.has('block:3,1'))
  assert.deepEqual([...(await load()).tiles.values()],[{i:3,j:1,hp:2}])
})
test('online ranking sorts by cumulative kills, ties share a rank and practice is excluded',()=>{
  const {room,clients:[a,b],send}=party(2)
  b.info.p.hp=1
  send(a,'attack')
  assert.equal(room.store.scores.get(a.info.tag),1)
  const rows=standings([b.info.p,{id:'dummy',score:9},a.info.p,{id:'z',name:'新規',score:0}])
  assert.equal(rows[0].p.id,a.info.p.id)
  assert.deepEqual(rows.map(r=>r.rank),[1,2,2])
  const {room:solo,clients:[p],send:practice}=party(1)
  practice(p,'practice')
  p.info.target.hp=1
  practice(p,'attack')
  assert.equal(solo.store.scores.size,0)
})
test('projectile KOs persist without storing names or adding leaderboard queries',async()=>{
  const {room,clients:[a,b],send}=party(2)
  const {load,store,writes}=persistence()
  room.store=(await load()).store
  b.info.p.hp=1
  send(a,'skill')
  room.advance(a.info.p.t+800)
  assert.equal(room.store.scores.get(a.info.tag),1)
  room.store.flush()
  assert.equal(writes.length,1)
  assert.ok(!JSON.stringify([...store]).includes(a.info.p.name))
  const restored=await load()
  const socket={serializeAttachment(){},send(s){this.message=JSON.parse(s)}}
  restored.join(socket,{tag:a.info.tag,name:'新しい表示名',until:Date.now()+20000})
  assert.equal(socket.message.players[0].score,1)
  assert.ok(!JSON.stringify(socket.message).includes(a.info.tag))
})
test('offscreen labels point along all four edges and remain separate on the same side',()=>{
  const make=(id,x,y)=>({id,x,y,name:'プレイヤー'+id,hp:100})
  const list=[make('1',0,500),make('2',0,1000),make('3',0,0),make('4',-700,500),
    make('5',650,500),make('6',720,500),make('7',0,520),make('dummy',-1000,500)]
  const tags=edgeNames(list,200,855,1,400,700,67)
  assert.equal(tags.length,5)
  assert.deepEqual(new Set(tags.map(t=>t.edge)),new Set(['top','bottom','left','right']))
  const right=tags.filter(t=>t.edge==='right')
  assert.ok(Math.abs(right[1].y-right[0].y)>=26)
  assert.ok(tags.every(t=>t.x>0&&t.x<400&&t.y>67&&t.y<700))
})

test('two fast taps before a network reply send build then remove, never two builds',t=>{
  const original=globalThis.WebSocket,frames=[]
  let socket
  globalThis.location={href:'https://example.test/'}
  globalThis.WebSocket=class{
    constructor(){socket=this;this.readyState=1}
    send(s){if(s.startsWith('{'))frames.push(JSON.parse(s))}
    close(){}
  }
  const room=world({ready(){},count(){},terrain(){}})
  t.after(()=>{room.close();globalThis.WebSocket=original;delete globalThis.location})
  room.open()
  const {p}=setup(),b={i:4,j:1}
  const emit=m=>socket.onmessage({data:JSON.stringify({t:start,players:[p],...m})})
  emit({op:'ready',id:p.id,until:start+60000})
  room.tapTile(b)
  room.tapTile(b)
  assert.deepEqual(frames.map(m=>m.a),['build','chip'])
  emit({op:'update',by:p.id,ack:1,action:'build',tiles:[{...b,hp:2}]})
  assert.ok(room.tiles.get('4,1').mine)
  emit({op:'update',by:p.id,ack:2,action:'chip',tiles:[{...b,hp:0}]})
  assert.equal(room.tiles.size,0)
})

test('a third directional tap chains a single forward attack with an independent cooldown',()=>{
  for(const side of [-1,1]){
    const {p}=setup()
    assert.ok(!rush(p,side,start))
    assert.ok(dash(p,side,start))
    const q=pose(p,start+120)
    assert.ok(!rush(q,-side,q.t))
    assert.ok(rush(q,side,q.t))
    assert.ok(!rush(q,side,q.t))
    assert.equal(q.rushAt,q.t+RUSH_CD)
    assert.equal(q.skillAt,0)
    assert.equal(q.swing.kind,'rush')
    assert.equal(launch(q,4).face,side)
    assert.equal(pose(q,q.t+300).x,side*(104+256))
    assert.ok(dash(q,side,q.t+600))
    assert.equal(rush(q,side,q.t+650),false)
    assert.ok(dash(q,side,q.rushAt))
    assert.equal(rush(q,side,q.rushAt+TAP_WINDOW+100),false)
    assert.ok(dash(q,side,q.rushAt+600))
    steer(q,-side,q.rushAt+640)
    steer(q,side,q.rushAt+660)
    assert.equal(rush(q,side,q.rushAt+680),false)
  }
  assert.ok(!validCommand({n:1,a:'rush',x:0}))
  const {room,clients:[a,b],send}=party(2)
  send(a,'rush',{x:1})
  assert.equal(room.flights.size,0)
  send(a,'dash',{x:1})
  send(a,'rush',{x:1})
  const shot=b.out.at(-1).shot
  assert.equal(shot.kind,'rush')
  room.advance(shot.end+200)
  assert.equal(b.info.p.hp,78)
  assert.equal(room.timer,null)
})

test('dive is airborne only and respects platforms, double jumps and cooldowns',()=>{
  const {p}=setup()
  assert.ok(!drop(p))
  assert.ok(begin(p,'jump',[],start))
  const air=pose(p,start+170)
  assert.ok(drop(air))
  assert.ok(!drop(air))
  assert.equal(air.jumps,1)
  const tiles=new Map([['0,0',{i:0,j:0,hp:2}]])
  const landing=pose(air,air.t+60,tiles)
  assert.equal(landing.y,BLOCK)
  assert.ok(landing.grounded&&!landing.dive)
  assert.equal(landing.jumps,0)
  assert.ok(begin(air,'jump',[],air.t))
  assert.equal(air.jumps,2)
  assert.ok(!air.dive&&air.vy>0)
  assert.equal(pose(air,air.t+LEAP*2).y,0)
})

test('all eight weapons charge on server time, consuming no ultimate gauge',()=>{
  const names=new Set()
  for(const [key,w] of Object.entries(weapons)){
    names.add(w.chargedArt)
    for(const [ms,level,kind,cd] of [[HALF-1,0,'skill',SKILL],[HALF,1,'power',820],[FULL-1,1,'power',820],[FULL,2,'full',1100]]){
      const {p}=setup()
      equip(p,key)
      assert.ok(focus(p,start+WINDUP))
      assert.ok(!focus(p,start+WINDUP+10))
      assert.ok(!begin(p,'attack',[],start+300))
      assert.equal(chargeLevel(p,start+ms),level)
      assert.ok(begin(p,'skill',[],start+ms))
      const shot=launch(p,1)
      assert.equal(shot.kind,kind)
      assert.equal(p.focus,null)
      assert.equal(p.skillAt,start+ms+cd)
      assert.ok(!focus(p,p.skillAt-1))
      assert.equal(p.goldAt,start+CHARGE)
      assert.ok(w.full.damage>w.power.damage&&w.power.damage>w.skill.damage)
      assert.ok(w.full.reach>w.power.reach&&w.power.reach>w.skill.reach)
      assert.ok(w.full.walls>w.power.walls)
    }
  }
  assert.equal(names.size,8)
  for(const kind of ['power','full'])assert.ok(!validCommand({a:kind,n:1}))
})

test('cancel, switching weapons, and releasing a skill leave no stuck focus on other screens',()=>{
  const {room,clients:[a,b],send}=party(2)
  send(a,'attack',{hold:true})
  send(a,'focus')
  assert.equal(room.holds.size,0)
  assert.ok(b.out.at(-1).players[0].focus)
  send(a,'cancel')
  assert.equal(b.out.at(-1).players[0].focus,null)
  send(a,'focus')
  send(a,'equip',{weapon:'staff'})
  assert.equal(b.out.at(-1).players[0].focus,null)
  send(a,'focus')
  a.info.p.ready=Date.now()+350
  send(a,'skill')
  assert.equal(b.out.at(-1).players[0].focus,null)
  assert.equal(room.flights.size,0)
  assert.equal(room.timer,null)
})

test('full sword skill passes two walls, hits each player once and stops at the next wall',()=>{
  const {room,clients:[a,b,c],send}=party(3)
  b.info.p.x=300;c.info.p.x=550
  send(a,'build',{i:2,j:0,more:[[3,0],[6,0]]})
  send(a,'focus',{t:0})
  assert.ok(a.info.p.focus.t>Date.now()-2000)
  a.info.p.focus.t-=FULL
  send(a,'skill')
  const shot=b.out.at(-1).shot
  assert.equal(shot.kind,'full')
  room.advance(shot.end+20)
  assert.equal(b.info.p.hp,60)
  assert.equal(c.info.p.hp,100)
  assert.equal(room.tiles.size,0)
  assert.equal(b.out.filter(m=>m.action==='wall').length,3)
  assert.equal(b.out.filter(m=>m.stop===shot.id).length,1)
  assert.equal(room.timer,null)
})

test('building strokes validate every cell and share a single placement update while moving',()=>{
  const {room,clients:[a,b],send}=party(2)
  for(const more of [null,{},['1,2'],[[150,2]],[[1,-1]],[[0,2.5]],[[2,2,2]],Array(8).fill([1,2])])
    assert.ok(!validCommand({a:'build',i:4,j:3,n:1,more}))
  assert.ok(!validCommand({a:'chip',i:4,j:3,n:1,more:[[2,2]]}))
  send(a,'move',{x:1})
  send(b,'build',{i:4,j:3})
  const length=b.out.length
  send(a,'build',{i:3,j:3,more:[[1,0],[4,3],[5,3],[5,3],[6,3]]})
  assert.equal(b.out.length,length+1)
  assert.deepEqual(b.out.at(-1).tiles.map(b=>b.i),[3,5,6])
  assert.equal(a.info.p.mx,1)
  assert.equal(room.store.owners.get('4,3'),b.info.tag)
  assert.equal(room.store.owners.get('5,3'),a.info.tag)
  send(a,'chip',{i:5,j:3})
  assert.ok(!room.tiles.has('5,3'))
  assert.ok(room.tiles.has('4,3'))
})

const boundary=Date.parse('2026-12-22T12:00:00+09:00')
test('all builders reset together at :00, including platforms placed a millisecond before',t=>{
  let now=boundary-5000
  t.mock.method(Date,'now',()=>now)
  const {room,clients:[a,b],send}=party(2)
  send(a,'build',{i:2,j:0})
  Object.assign(b.info.p,{x:160,y:BLOCK,grounded:true,hp:63,weapon:'axe',score:9})
  now=boundary-1
  send(b,'build',{i:4,j:8,more:[[5,8],[6,8]]})
  assert.equal(room.tiles.size,4)
  assert.equal(room.store.until,boundary)
  assert.equal(b.info.p.y,BLOCK)
  now=boundary
  room.alarm()
  for(const u of [a,b]){
    const msg=u.out.at(-1)
    assert.equal(msg.action,'reset')
    assert.equal(msg.t,boundary)
    assert.equal(msg.players.length,2)
    assert.ok(!('tiles' in msg))
  }
  assert.equal(room.tiles.size,0)
  assert.equal(room.store.owners.size,0)
  assert.equal(room.store.groups.size,0)
  assert.equal(b.info.p.y,BLOCK)
  assert.ok(!b.info.p.grounded)
  assert.equal(pose(b.info.p,boundary+260,room.tiles).y,0)
  assert.equal(b.info.p.hp,63)
  assert.equal(b.info.p.weapon,'axe')
  assert.equal(b.info.p.score,9)
  room.alarm()
  assert.equal(b.out.filter(m=>m.action==='reset').length,1)
  assert.equal(nextHour(boundary),boundary+3600000)
})

test('a late wake processes the reset before the first new build and ignores stale taps',t=>{
  let now=boundary-120
  t.mock.method(Date,'now',()=>now)
  const {room,clients:[a,b],send}=party(2)
  send(a,'build',{i:4,j:4,until:boundary})
  now=boundary+180
  send(b,'build',{i:4,j:4,until:nextHour(now)})
  assert.deepEqual(a.out.slice(-2).map(m=>m.action),['reset','build'])
  send(a,'chip',{i:4,j:4,until:boundary})
  send(a,'build',{i:7,j:4,until:boundary})
  assert.equal(room.tiles.size,1)
  assert.equal(room.tiles.get('4,4').hp,2)
  assert.equal(room.store.owners.get('4,4'),b.info.tag)
  assert.equal(room.store.until,nextHour(boundary))
  a.readyState=b.readyState=3
  room.advance(boundary+3600000)
  assert.equal(room.tiles.size,0)
})

test('the reset clears persisted and unsaved terrain, keeping scores, including pending KOs',async t=>{
  let now=boundary-5000
  t.mock.method(Date,'now',()=>now)
  const db=persistence([['kills',[['first',4]]],['unrelated',12]])
  const room=await db.load()
  for(let i=-150;i<=145;i+=16)for(let j=0;j<150;j+=16)
    room.store.apply([{i,j,hp:2}],'a')
  room.store.flush()
  assert.deepEqual(db.alarms,[boundary])
  assert.ok(db.store.size>128)
  const resumed=await db.load()
  assert.equal(resumed.tiles.size,190)
  assert.deepEqual(db.alarms,[boundary])
  now=boundary-10
  resumed.store.apply([{i:2,j:1,hp:2}],'b')
  resumed.store.score('second',9)
  now=boundary+50
  resumed.alarm()
  assert.equal(resumed.store.timer,null)
  assert.equal(resumed.store.changed.size,0)
  assert.deepEqual([...db.store],[['kills',[['first',4],['second',9]]],['unrelated',12]])
  const restored=await db.load()
  assert.equal(restored.tiles.size,0)
  assert.equal(restored.store.scores.get('second'),9)
  restored.store.apply([{i:7,j:3,hp:2}],'a')
  restored.store.flush()
  assert.deepEqual(db.alarms,[boundary,nextHour(now)])
  restored.alarm()
  assert.ok(restored.tiles.has('7,3'))
  assert.equal(db.alarm,nextHour(now))
})

test('unoccupied rooms and undated pre-release blocks expire before a later join',async t=>{
  let now=boundary+3*3600000
  t.mock.method(Date,'now',()=>now)
  for(const markers of [[],[['terrainUntil',boundary]]]){
    const db=persistence([['block:1,1',{i:1,j:1,hp:2}],['block:r:1,0',[[17,0,2,'former']]],...markers])
    const room=await db.load()
    const ws={serializeAttachment(){},send(s){this.msg=JSON.parse(s)}}
    room.join(ws,{tag:'new',name:'新規',until:now+5000})
    assert.deepEqual(ws.msg.tiles,[])
    assert.equal(db.store.size,0)
    assert.equal(db.alarms.length,0)
  }
})

test('a flying sword no longer hits expired cover when an alarm arrives late',t=>{
  let now=boundary-20
  t.mock.method(Date,'now',()=>now)
  const {room,clients:[a,b],send}=party(2)
  b.info.p.x=325
  send(a,'build',{i:2,j:0})
  send(a,'skill')
  assert.ok(room.next.wall&&room.next.at>boundary)
  now=boundary+800
  room.alarm()
  assert.equal(b.info.p.hp,76)
  assert.equal(room.timer,null)
  assert.deepEqual(b.out.slice(-2).map(m=>m.action),['reset','impact'])
})

test('local clock clears idle terrain once, resets a held brush and uses no extra requests',t=>{
  const original=globalThis.WebSocket,sent=[]
  let socket,resets=0
  globalThis.location={href:'https://example.test/'}
  globalThis.WebSocket=class{
    constructor(){socket=this;this.readyState=1}
    send(s){sent.push(s)}
    close(){}
  }
  const room=world({ready(){},count(){},terrain(){},resetTerrain(){resets++}})
  t.after(()=>{room.close();globalThis.WebSocket=original;delete globalThis.location})
  const p=createFighter('b','builder',[],boundary-700)
  p.x=160;p.y=BLOCK
  const emit=m=>socket.onmessage({data:JSON.stringify({players:[p],...m})})
  room.open()
  emit({op:'ready',t:p.t,id:p.id,until:boundary+20000,tiles:[{i:2,j:0,hp:2}]})
  assert.equal(room.frames(boundary-1)[0].y,BLOCK)
  assert.equal(room.frames(boundary)[0].y,BLOCK)
  assert.equal(room.frames(boundary+230)[0].y,0)
  assert.equal(room.tiles.size,0)
  assert.equal(resets,1)
  emit({op:'update',t:boundary,action:'reset',players:[{...p,t:boundary,grounded:false}]})
  assert.equal(resets,1)
  emit({op:'update',t:boundary+500,action:'build',tiles:[{i:5,j:4,hp:2}]})
  assert.equal(room.tiles.size,1)
  assert.deepEqual(sent,['ping'])
})
