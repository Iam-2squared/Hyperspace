import test from 'node:test'
import assert from 'node:assert/strict'
import worker,{displayName} from '../server/worker.js'
import {testEnv} from '../tools/mock.mjs'
import { createFlight,command,step, ZERO,distance } from '../src/flight.js'
const origin='https://flight.example'
const login={attendanceNumber:2,accountPin:'0000',cohortCode:'202511',attemptId:'a'.repeat(43)}
function post(env,path,data={},cookie='',source=origin){
  return worker.fetch(new Request(origin+'/api/'+path,{method:'POST',headers:{Cookie:cookie,Origin:source,'Content-Type':'application/json'},body:JSON.stringify(data)}),env)
}
async function signed(env,n=2){
  const response=await post(env,'login',{...login,attendanceNumber:n})
  assert.equal(response.status,200)
  const set=response.headers.get('Set-Cookie')
  assert.match(set,/Secure; HttpOnly; SameSite=Strict/)
  const user=await response.json()
  assert.deepEqual(Object.keys(user).sort(),['best','name'])
  return set.split(';')[0]
}
test('auth gate fails closed and checks origin, body length, and account revocation',async()=>{
  const env=testEnv()
  for(const p of ['start','split','finish','ranking','session'])assert.equal((await post(env,p)).status,401)
  assert.equal((await post(env,'login',login,'','https://unrelated.example')).status,403)
  assert.equal((await post(env,'login',{...login,accountPin:'1'})).status,400)
  assert.equal((await post(env,'login',{...login,attemptId:'x'.repeat(4400)})).status,400)
  assert.equal((await post(env,'login',{...login,accountPin:'1111'})).status,401)
  const token=await signed(env)
  assert.equal((await post(env,'session',{},token)).status,200)
  await post(env,'logout',{},token)
  const stale=await post(env,'start',{physics:2},token)
  assert.equal(stale.status,401);assert.match(stale.headers.get('Set-Cookie'),/Max-Age=0/)
  delete env.KGS_AUTH
  assert.equal((await post(env,'login',login)).status,503)
})
test('display names do not expose attendance-number fallbacks or bidi controls',()=>{
  const member={displayName:'11期・9番',name:'KGSプレイヤー a31e42'}
  assert.equal(displayName(member),member.name)
  assert.equal(displayName({displayName:'  Pilot\u202e 1  '}),'Pilot 1')
  assert.equal(displayName({name:'11期・9番'}),'パイロット')
})
async function ready(env,token){
  const response=await post(env,'start',{physics:2},token)
  assert.equal(response.status,200)
  const {seed,flight}=await response.json()
  return {seed,flight,f:createFlight(seed)}
}
function leg(f,pass){
  const sector=f.sector,keys=[]
  while(!f.dead && f.sector===sector){
    let key=ZERO
    if(pass){
      const threats=f.obstacles.filter(r=>r.at>f.time-5 && r.at<f.time+24)
      let max=-Infinity,dx=0,dy=0
      for(let i=0;i<12;i++){
        const a=Math.PI*i/6,x=Math.cos(a)*.69,y=Math.sin(a)*.69
        const separation=Math.min(1,...threats.map(r=>Math.hypot(x-r.x,y-r.y)-r.r))
        const value=separation-.26*Math.hypot(x-f.x,y-f.y)
        if(value>max){max=value;dx=x-f.x;dy=y-f.y}
      }
      key=command(dx*3,dy*3)
    }
    step(f,key);keys.push(key)
  }
  return {sector,commands:Buffer.from(keys).toString('base64')}
}
test('verified best only, sorted by account, retries are atomic and cross-user writes fail',async()=>{
  const env=testEnv(),alice=await signed(env,1),bob=await signed(env,3)
  for(const token of [alice,bob,alice]){
    const {flight,f}=await ready(env,token)
    const result={flight,...leg(f,false),name:'fake',distance:1e20}
    assert.equal((await post(env,'finish',result,token)).status,422)
    assert.equal((await post(env,'finish',result,token===alice?bob:alice)).status,409)
    await env.DB.prepare('UPDATE pilots SET started=started-10000 WHERE flight_id=?').bind(flight).run()
    const submit=await post(env,'finish',result,token)
    const {board}=await submit.json()
    const own=board.find(x=>x.mine)
    assert.equal(own.last,distance(f))
    assert.ok(own.best>=own.last && own.best<1e20)
    assert.ok(!JSON.stringify(board).includes('fake'))
    assert.ok(!board.some(x=>x.account||x.seed||x.flight_id))
    assert.equal((await post(env,'finish',result,token)).status,200)
  }
  const {board}=await (await post(env,'ranking',{},alice)).json()
  assert.equal(board.length,2)
  assert.ok(board[0].best>=board[1].best)
  assert.equal((await env.DB.prepare('SELECT SUM(attempts) as n FROM pilots').bind().first()).n,3)
})
test('leg-by-leg replay continues past warp and rejects a missing checkpoint',async()=>{
  const env=testEnv(),user=await signed(env)
  const {flight}=await ready(env,user)
  let seed=0,f,first,second
  do {
    f=createFlight(++seed);first=leg(f,true)
    if(!f.dead)second=leg(f,true)
  }while(f.dead && seed<100)
  assert.equal(f.sector,2)
  await env.DB.prepare('UPDATE pilots SET seed=?,started=started-85000 WHERE flight_id=?').bind(seed,flight).run()
  assert.equal((await post(env,'split',{flight,...second},user)).status,409)
  for(const part of [first,first,second]){
    assert.equal((await post(env,'split',{flight,...part},user)).status,200)
  }
  const last=leg(f,false)
  const response=await post(env,'finish',{flight,...last},user)
  assert.equal((await response.json()).board[0].best,distance(f))
})
test('in-flight v1 scores survive deployment and all new flights require v2',async()=>{
  const env=testEnv(),user=await signed(env,4)
  const legacy=crypto.randomUUID(),seed=719
  assert.equal((await post(env,'start',{},user)).status,409)
  const {flight}=await ready(env,user)
  assert.match(flight,/^v2_/)
  await env.DB.prepare('UPDATE pilots SET seed=?,flight_id=?,started=started-20000 WHERE flight_id=?').bind(seed,legacy,flight).run()
  const record={sector:0,commands:Buffer.alloc(139,ZERO).toString('base64')}
  assert.equal((await post(env,'finish',{...record,flight:'v2_'+legacy},user)).status,409)
  const result=await post(env,'finish',{...record,flight:legacy},user)
  assert.equal(result.status,200)
  assert.equal((await result.json()).board[0].last,distance({sector:0,time:139}))
})
