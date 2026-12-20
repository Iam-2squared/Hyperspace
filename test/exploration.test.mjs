import test from 'node:test'
import assert from 'node:assert/strict'
import {testEnv} from '../tools/mock.mjs'
import worker,{Fleet} from '../server/worker.js'
import {worlds,locate,plan,home,dist,validPose,inRange,constrain,pilot,resolve,forward} from '../src/universe.js'
const origin='https://test.example'
const post=(env,op,obj={},cookie='')=>worker.fetch(new Request(origin+'/api/'+op,{method:'POST',
  headers:{Origin:origin,'Content-Type':'application/json',cookie},body:JSON.stringify(obj)}),env)
async function account(env,attendanceNumber){
  const login=await post(env,'login',{cohortCode:'202511',attendanceNumber,accountPin:'0000',attemptId:'Z'.repeat(43)})
  const cookie=login.headers.get('set-cookie').split(';')[0]
  return (op,revision,args={})=>post(env,'explore',{op,revision,...args},cookie)
}
test('all pairs of destinations can be reached without crossing a planet or star',()=>{
  for(const start of worlds){
    const source=locate(plan(home(),start.id,0),999999)
    for(const w of worlds){
      if(start===w)continue
      const route=plan(source,w.id,100)
      let previous=source.p
      const count=Math.ceil((route.end-route.start)/125)
      for(let i=0;i<=count;i++){
        const f=locate(route,100+125*i)
        assert.ok(validPose(f))
        assert.ok(dist(f.p,previous)<8)
        assert.ok(dist(constrain(f.p),f.p)<.00001)
        previous=f.p
      }
      assert.ok(inRange(previous,w))
    }
  }
})
test('autopilot advances without frames, stops and looks at the target on arrival',()=>{
  const s=home(),w=worlds[2],route=plan(s,w.id,23500)
  const mid=resolve({...s,route},(route.start+route.end)/2)
  assert.ok(mid.route&&dist(mid.p,w.p)<dist(s.p,w.p))
  const late=resolve(mid,route.end+86400000)
  assert.equal(late.route,null)
  assert.deepEqual(late.p,locate(route,route.end).p)
  assert.ok(inRange(late.p,w))
  assert.ok(dist(late.p.map((x,i)=>x+forward(late.yaw,late.pitch)[i]*w.r*2.82),w.p)<.001)
})
test('manual steering, braking, reversing, high speed collision safety and limits',()=>{
  const s={...home(),speed:0,p:[0,0,42],pitch:0}
  assert.equal(pilot(s,.6,0,0,2),false)
  assert.equal(s.speed,0)
  assert.ok(s.p[2]>=worlds[0].r*1.18-.001)
  for(let j=0;j<12;j++)pilot(s,.1,.5,.2,-1)
  assert.ok(s.yaw>0&&s.pitch>0&&s.speed<0)
  for(let j=0;j<20;j++)pilot(s,.1,0,0,0)
  assert.equal(s.speed,0)
  assert.equal(constrain([9000,0,0])[0],4400)
})
test('private state, validation, stale revisions and separated legacy scores',async()=>{
  const env=testEnv(),a=await account(env,1),b=await account(env,2)
  assert.equal((await post(env,'explore',{op:'open'})).status,401)
  const initial=await (await a('open')).json()
  const {revision,state}=initial
  assert.equal(revision,0)
  assert.equal((await a('helm',0,{...state,p:[0,0,'0']})).status,400)
  assert.equal((await a('helm',0,{...state,pitch:4})).status,400)
  assert.equal((await a('helm',0,{...state,p:[2200,20,6]})).status,409)
  assert.equal((await a('scan',0,{id:'solis'})).status,422)
  assert.equal((await a('outfit',0,{ship:'<svg>',color:0})).status,400)
  assert.equal((await a('outfit',0,{ship:'ハヤブサ 01',color:9})).status,400)
  const race=await Promise.all([a('outfit',0,{ship:'ハヤブサ 01',color:2}),a('outfit',0,{ship:'ハヤブサ 01',color:2})])
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
  const write=await a('helm',1,{...state,p:[3,15,98],book:{solis:1},target:'luma'})
  const actual=await write.json()
  assert.deepEqual(actual.state.p,[3,15,98])
  assert.deepEqual(actual.state.book,{})
  assert.equal(actual.state.ship,'ハヤブサ 01')
  const scan=await (await a('scan',2,{id:'nereid'})).json()
  assert.equal(scan.state.book.nereid,scan.now)
  const again=await (await a('scan',3,{id:'nereid'})).json()
  assert.deepEqual(again.state.book,scan.state.book)
  const other=await (await b('open')).json()
  assert.deepEqual(other.state.book,{})
  assert.equal(other.state.ship,'Kestrel')
  assert.equal((await env.DB.prepare('SELECT count(*) as n FROM pilots').bind().first()).n,0)
})
test('server chooses route and timestamps, restores after closing and accepts a scan only on arrival',async()=>{
  const env=testEnv(),a=await account(env,3)
  assert.equal((await a('course',0,{id:'foo'})).status,400)
  const trip=await (await a('course',0,{id:'luma',start:1,end:2})).json()
  assert.equal(trip.state.route.start,trip.now)
  assert.ok(trip.state.route.end>trip.now+4000)
  assert.equal((await a('scan',1,{id:'luma'})).status,422)
  const prev=Date.now
  try{
    Date.now=()=>trip.now+6000
    const mid=await (await a('open')).json()
    assert.ok(mid.state.route&&dist(mid.state.p,trip.state.p)>25)
    Date.now=()=>trip.state.route.end+15000
    const late=await (await a('open')).json()
    assert.equal(late.state.route,null)
    assert.equal((await a('scan',1,{id:'luma'})).status,200)
  }finally{Date.now=prev}
})
test('fleet handshake requires same origin, WebSocket upgrade and active KGS session',async()=>{
  const env=testEnv()
  for(const [source,upgrade,status] of [[origin,'websocket',401],[origin,'',403],['https://other.example','websocket',403]]){
    const r=await worker.fetch(new Request(origin+'/api/fleet',{headers:{Origin:source,Upgrade:upgrade}}),env)
    assert.equal(r.status,status)
  }
})
test('fleet strips identifiers and untrusted names, and rejects invalid positions and expired sockets',()=>{
  const set=new Set(),fleet=new Fleet({getWebSockets:()=>[...set],acceptWebSocket:ws=>set.add(ws)})
  const connect=(name)=>{
    const sock={readyState:1,received:[],send(msg){this.received.push(JSON.parse(msg))},close(code){this.readyState=3;this.code=code},
      serializeAttachment(x){this.meta=x},deserializeAttachment(){return this.meta}}
    fleet.join(sock,{name,tag:'secret'+name,until:Date.now()+10000})
    return sock
  }
  const a=connect('one'),b=connect('two')
  assert.equal(b.received[0].name,'one')
  const n=b.received.length
  fleet.webSocketMessage(a,JSON.stringify({p:[0,9,0],yaw:0,pitch:0,color:-1}))
  assert.equal(b.received.length,n)
  fleet.webSocketMessage(a,JSON.stringify({p:[0,9,0],yaw:0,pitch:0,color:2,name:'spoofed'}))
  assert.equal(b.received.at(-1).op,'move')
  assert.doesNotMatch(JSON.stringify(b.received),/secret|spoofed/)
  a.meta.until=0;fleet.webSocketMessage(a,'ping')
  assert.equal(a.code,4001)
  fleet.webSocketClose(a);assert.equal(b.received.at(-1).op,'exit')
})
