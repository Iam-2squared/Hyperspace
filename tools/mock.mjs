// Local test adapter only. The production entry point never imports this file.
import { DatabaseSync } from 'node:sqlite'
import {readFileSync} from 'node:fs'
export function testEnv(){
  const sqlite=new DatabaseSync(':memory:')
  sqlite.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'))
  const key='A'.repeat(64)
  const sessions=new Map()
  return {
    DB:{prepare(q){
      const stmt=sqlite.prepare(q)
      return {bind(...a){return {async first(){return stmt.get(...a)},async all(){return {results:stmt.all(...a)}},async run(){return {meta:stmt.run(...a)}}}}}
    }},
    KGS_HYPERSPACE_INTEGRATION_SECRET:key,
    KGS_AUTH:{async fetch(req){
      const action=new URL(req.url).pathname.split('/').pop()
      const {accountPin,attendanceNumber,token}=await req.json()
      if(req.headers.get('Authorization')!=='Bearer '+key) return new Response(null,{status:403})
      if(action==='logout') {sessions.delete(token);return Response.json({ok:true})}
      let ticket=token
      if(action==='login' && accountPin==='0000'){
        ticket=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
        sessions.set(ticket,attendanceNumber)
      }
      const n=sessions.get(ticket)
      if(!n)return new Response(null,{status:401})
      return Response.json({token:ticket,member:{id:n.toString(16).padStart(64,'0'),displayName:'Test Pilot '+n},expiresAt:new Date(Date.now()+3600000).toISOString()})
    }}
  }
}
