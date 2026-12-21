import {playGate} from './play-gate.mjs'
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
    (/^KGSプレイヤー [a-f0-9]{6}$/.test(member?.name) ? member.name : '剣士')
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
    return reply({name},200,login ? sessionHeader(data.token,Math.min(ttl,604800)) : {})
  }
  return {id,name,until:Math.min(Date.parse(data.expiresAt),Date.now()+30*60000)}
}

export { Fleet } from './fleet.js'
const gameWorker = {
  async fetch(req,env){
    const url=new URL(req.url)
    if(url.pathname==='/api/health'&&req.method==='GET')
      return reply({game:'STICK BATTLE',version:'3.6.0',configured:!!(env.KGS_AUTH&&env.KGS_HYPERSPACE_INTEGRATION_SECRET),world:!!env.FLEET})
    if(url.pathname==='/api/world'){
      if(req.method!=='GET'||req.headers.get('Origin')!==url.origin||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')
        return error('Forbidden',403)
      try{
        const who=await authenticate(req,env,{},'world')
        if(who instanceof Response)return who
        // One namespace and a single object for all eligible KGS cohorts.
        const room=env.FLEET.getByName('stick-battle-global')
        // The world uses only a game-specific, opaque owner key. Neither
        // the KGS member id nor the session token belongs in saved terrain.
        const bytes=new TextEncoder().encode('stick-battle:builder:'+who.id)
        const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
        const tag=Array.from(digest.subarray(0,16),n=>n.toString(16).padStart(2,'0')).join('')
        const player={name:who.name,tag,until:who.until}
        return await room.fetch(new Request('https://world.internal/join',{headers:{
          Upgrade:'websocket','X-Crew':encodeURIComponent(JSON.stringify(player))
        }}))
      }catch{return error('ワールドに接続できません。',503)}
    }
    const action=/^\/api\/(login|logout|session)$/.exec(url.pathname)?.[1]
    if(!action)return error('Not found',404)
    if(req.method!=='POST')return error('POST required',405)
    if(req.headers.get('Origin')!==url.origin||req.headers.get('Content-Type')?.split(';')[0]!=='application/json')
      return error('Forbidden',403)
    try{
      const body=await input(req)
      if(!body)return error('Invalid input')
      return await authenticate(req,env,body,action)
    }catch{return error('認証に接続できません。',503)}
  }
}
export default {fetch(req,env){return playGate(req,env,()=>gameWorker.fetch(req,env))}}
