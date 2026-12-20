import { explore } from './explorer.js'
export { Fleet } from './fleet.js'
import { HZ, WARP, distance, duration, replay } from '../src/flight.js'
import { replayV1 } from './replay-v1.js'

const cookie = '__Host-hyperspace'
const tokenPattern = /^[A-Za-z0-9_-]{43}$/
const sessionHeader = (token,age) => ({
  'Set-Cookie': cookie+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age
})
const reply = (obj,status=200,headers={}) => Response.json(obj, {
  status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}
})
const error = (msg,status=400) => reply({error:msg},status)
const signIn = (expired=false) => expired
  ? reply({error:'ログインの有効期限が切れました。もう一度ログインしてください。',expired:true},401,sessionHeader('',0))
  : error('KGSアカウントでログインしてください。',401)

async function input(req) {
  const reader=req.body?.getReader()
  if(!reader) return null
  let count=0, data=''
  const decoder=new TextDecoder('utf-8',{fatal:true})
  try {
    while (true) {
      const {value, done}=await reader.read()
      if (done) break
      count+=value.length
      if(count>4096){await reader.cancel();return null}
      data+=decoder.decode(value,{stream:true})
    }
    const obj=JSON.parse(data+decoder.decode())
    return obj && typeof obj==='object' && !Array.isArray(obj) ? obj : null
  } catch {return null}
}

async function identity(env,action,body) {
  const key=env.KGS_HYPERSPACE_INTEGRATION_SECRET
  if (!env.KGS_AUTH || !key || key.length<32) throw Error('KGS unavailable')
  const request=new Request('https://kgs01.yosuke-gw.workers.dev/api/integrations/hyperspace/'+action,{
    method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify(body)
  })
  return env.KGS_AUTH.fetch(request)
}
export function displayName(member) {
  let name = typeof member?.displayName==='string'
    ? member.displayName.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim() : ''
  if (/^(?:\d{1,2}期(?:生)?[・\s-]*)?\d{1,2}番$/.test(name)) name=''
  return Array.from(name).slice(0,32).join('') ||
    (/^KGSプレイヤー [a-f0-9]{6}$/.test(member?.name) ? member.name : 'パイロット')
}

async function authenticate(req,env,body,action) {
  const token=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-hyperspace=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
  if (action==='logout'){
    if (token) try {await identity(env,'logout',{token})} catch {}
    return reply({ok:true},200,sessionHeader('',0))
  }
  const login=action==='login'
  let credentials={token}
  if(login) {
    const {attendanceNumber,accountPin,cohortCode,attemptId}=body
    if (!['202511','202612'].includes(cohortCode) || !Number.isInteger(attendanceNumber)
      || attendanceNumber<1 || attendanceNumber>(cohortCode==='202612'?42:40)
      || typeof accountPin!=='string' || !/^\d{4}$/.test(accountPin)
      || typeof attemptId!=='string' || !tokenPattern.test(attemptId)) return error('期生・出席番号・4桁のPINを確認してください。')
    credentials={attendanceNumber,accountPin,cohortCode,attemptId}
  } else if (!token) return signIn()
  const auth=await identity(env,login?'login':'verify',credentials)
  if(auth.status===429) return error('試行回数が上限に達しました。時間をおいてください。',429)
  if([400,401].includes(auth.status)) return login ? error('期生・出席番号・PINを確認してください。',401) : signIn(true)
  if(!auth.ok) return error('KGS認証に接続できません。',503)
  const data=await auth.json(), id=data.member?.id
  const ttl=Math.floor((Date.parse(data.expiresAt)-Date.now())/1000)
  if(!(ttl>0) || !/^[a-f0-9]{64}$/.test(id) || (login && !tokenPattern.test(data.token))) return error('認証応答を確認できません。',502)
  const name=displayName(data.member)
  if(login || action==='session') {
    const record=await env.DB.prepare('SELECT best,name FROM pilots WHERE account=?').bind(id).first()
    if(record && record.name!==name) await env.DB.prepare('UPDATE pilots SET name=? WHERE account=?').bind(name,id).run()
    return reply({name,best:record?.best||0},200,login ? sessionHeader(data.token,Math.min(ttl,604800)) : {})
  }
  return {id,name,until:Math.min(Date.parse(data.expiresAt),Date.now()+10*60000)}
}

async function ranking(db,id) {
  const query='WITH board AS (SELECT account,name,best,last,ROW_NUMBER() OVER (ORDER BY best DESC, achieved_at ASC, account) AS rank FROM pilots WHERE attempts>0) SELECT name,best,rank,account=? AS mine,CASE WHEN account=? THEN last ELSE NULL END AS last FROM board WHERE rank<=10 OR account=? ORDER BY rank'
  const {results}=await db.prepare(query).bind(id,id,id).all()
  return reply({board:results})
}

async function finish(db,player,body,pass) {
  const {id,name}=player, {flight,sector,commands}=body
  if (typeof flight!=='string' || !/^(?:v2_)?[a-f0-9-]{36}$/.test(flight) || !Number.isSafeInteger(sector) || sector<0 ||
    typeof commands!=='string'|| commands.length>1400 || !/^[A-Za-z0-9+/]+={0,2}$/.test(commands)) return error('飛行データが不正です。')
  const row=await db.prepare('SELECT seed,leg,ticks,started,complete FROM pilots WHERE account=? AND flight_id=?').bind(id,flight).first()
  if (!row) return error('別のフライトが開始されました。',409)
  // Retried deliveries are idempotent. No distance, rank or name is accepted from a client.
  if(pass && sector<row.leg) return reply({ok:true})
  if(!pass && row.complete) return ranking(db,id)
  if (row.complete || row.leg!==sector) return error('チェックポイントの順序が違います。',409)
  let keys
  try {keys=Uint8Array.from(atob(commands),c=>c.charCodeAt(0))}
  catch {return error('操作記録を読み込めません。')}
  const ticks=row.ticks+keys.length
  if(keys.length>duration(sector)+WARP || ticks*1000/HZ>Date.now()-row.started+1200)
    return error('飛行時間を確認できません。',422)
  const verify=flight.startsWith('v2_')?replay:replayV1
  const f=verify(row.seed,keys,sector,pass)
  if(!f) return error('飛行結果を確認できません。',422)
  const where=' WHERE account=? AND flight_id=? AND leg=? AND complete=0'
  if(pass) {
    const up=await db.prepare('UPDATE pilots SET leg=leg+1,ticks=?'+where).bind(ticks,id,flight,sector).run()
    return up.meta.changes ? reply({ok:true}) : error('飛行は更新済みです。',409)
  }
  const km=distance(f)
  const up=await db.prepare('UPDATE pilots SET complete=1,name=?,last=?,attempts=attempts+1,achieved_at=CASE WHEN best<? THEN ? ELSE achieved_at END,best=MAX(best,?),ticks=?'+where)
    .bind(name,km,km,Date.now(),km,ticks,id,flight,sector).run()
  if(!up.meta.changes) return error('飛行は更新済みです。',409)
  return ranking(db,id)
}

export default {
  async fetch(req,env) {
    const url=new URL(req.url)
    if(url.pathname==='/api/health' && req.method==='GET')
      return reply({game:'Hyperspace',version:'2.0.0',configured:!!(env.KGS_AUTH && env.KGS_HYPERSPACE_INTEGRATION_SECRET && env.DB),fleet:!!env.FLEET})
    if(url.pathname==='/api/fleet'){
      if(req.method!=='GET'||req.headers.get('Origin')!==url.origin||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return error('Forbidden',403)
      try{
        const who=await authenticate(req,env,{},'fleet')
        if(who instanceof Response)return who
        const room=env.FLEET.getByName('solis')
        return await room.fetch(new Request('https://fleet.internal/join',{headers:{
          Upgrade:'websocket','X-Crew':encodeURIComponent(JSON.stringify({name:who.name,tag:who.id.slice(-24),until:who.until}))
        }}))
      }catch{return error('通信に接続できません。',503)}
    }
    const action=/^\/api\/(login|logout|session|explore|ranking|start|split|finish)$/.exec(url.pathname)?.[1]
    if(!action) return error('Not found',404)
    if(req.method!=='POST') return error('POST required',405)
    if(req.headers.get('Origin')!==url.origin || req.headers.get('Content-Type')?.split(';')[0]!=='application/json')
      return error('Forbidden',403)
    try {
      const body=await input(req)
      if(!body) return error('Invalid input')
      const who=await authenticate(req,env,body,action)
      if(who instanceof Response) return who
      if(action==='explore')return await explore(env.DB,who,body,reply,error)
      if(action==='start') {
        if(body.physics!==2)return error('新しいバージョンがあります。ページを再読み込みしてください。',409)
        const seed=crypto.getRandomValues(new Uint32Array(1))[0], flight='v2_'+crypto.randomUUID()
        await env.DB.prepare('INSERT INTO pilots (account,name,flight_id,seed,started) VALUES(?,?,?,?,?) ON CONFLICT(account) DO UPDATE SET name=excluded.name,flight_id=excluded.flight_id,seed=excluded.seed,started=excluded.started,leg=0,ticks=0,complete=0')
          .bind(who.id,who.name,flight,seed,Date.now()).run()
        return reply({flight,seed,name:who.name})
      }
      if(action==='ranking') return await ranking(env.DB,who.id)
      return await finish(env.DB,who,body,action==='split')
    } catch {
      return error('サービスに接続できません。もう一度お試しください。',503)
    }
  }
}
