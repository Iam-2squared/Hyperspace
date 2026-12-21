export function testEnv(){
  const key='A'.repeat(64)
  const sessions=new Map()
  function issue(n){
    const token='gp1_'+Buffer.from(crypto.getRandomValues(new Uint8Array(30))).toString('base64url').slice(0,39)
    sessions.set(token,n)
    return token
  }
  return {
    // This adapter is only imported by the loopback test server.
    login(req){
      return req.json().then(({accountPin,attendanceNumber:n})=>{
        if(req.headers.get('origin')!==new URL(req.url).origin||accountPin!=='0000'||!Number.isInteger(n)||n<1||n>42)
          return new Response(null,{status:403})
        const token=issue(n)
        return Response.json({name:'テスト剣士 '+n},{headers:{'Set-Cookie':'__Host-hyperspace='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=600'}})
      })
    },
    KGS_HYPERSPACE_INTEGRATION_SECRET:key,
    KGS_AUTH:{async fetch(req){
      const action=new URL(req.url).pathname.split('/').pop()
      const {token}=await req.json()
      if(req.headers.get('Authorization')!=='Bearer '+key) return new Response(null,{status:403})
      if(action==='logout') {sessions.delete(token);return Response.json({ok:true})}
      const n=sessions.get(token)
      if(!n)return new Response(null,{status:401})
      return Response.json({token,member:{id:n.toString(16).padStart(64,'0'),displayName:'テスト剣士 '+n},expiresAt:new Date(Date.now()+600000).toISOString()})
    }}
  }
}
