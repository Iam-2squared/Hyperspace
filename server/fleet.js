import {createFighter,pose,steer,begin,strike,validCommand} from '../src/battle.js'

// Reuse the deployed Durable Object namespace. Each open socket carries its
// own hibernation-safe state. Never broadcast a KGS identifier or a token.
export class Fleet {
  constructor(ctx){this.ctx=ctx;this.recent=new Map()}
  fetch(req){
    const pair=new WebSocketPair()
    this.join(pair[1],JSON.parse(decodeURIComponent(req.headers.get('X-Crew'))))
    return new Response(null,{status:101,webSocket:pair[0]})
  }
  send(ws,msg){
    try{ws.send(typeof msg==='string'?msg:JSON.stringify(msg))}catch{}
  }
  peers(except,t){
    const users=[]
    for(const socket of this.ctx.getWebSockets()){
      if(socket===except||socket.readyState!==1)continue
      const info=socket.deserializeAttachment()
      if(!info?.p||info.until<=t){socket.close(4001,'Renew session');continue}
      users.push({socket,info,p:pose(info.p,t)})
    }
    return users
  }
  join(ws,who){
    const t=Date.now(),users=this.peers(ws,t),others=[]
    for(const [key,r] of this.recent)if(r.until<t)this.recent.delete(key)
    let p=this.recent.get(who.tag)?.p
    this.recent.delete(who.tag)
    this.ctx.acceptWebSocket(ws)
    for(const u of users){
      if(u.info.tag===who.tag){
        p=u.p
        u.socket.serializeAttachment({...u.info,replaced:true})
        u.socket.close(4002,'Another tab')
      }else others.push(u)
    }
    const fighters=others.map(u=>u.p)
    for(const u of others)if(u.info.target){
      u.info.target=null
      u.socket.serializeAttachment(u.info)
    }
    p=p?pose(p,t):createFighter(crypto.randomUUID(),who.name,fighters,t)
    p.name=who.name
    steer(p,0,0,t)
    ws.serializeAttachment({tag:who.tag,until:who.until,p,last:0,period:t,count:0})
    this.send(ws,{op:'ready',t,id:p.id,players:[p,...fighters],until:who.until})
    const msg=JSON.stringify({op:'update',t,players:[p]})
    for(const u of others)this.send(u.socket,msg)
  }
  webSocketMessage(ws,raw){
    const info=ws.deserializeAttachment(),t=Date.now()
    if(!info?.p||info.replaced||t>=info.until){ws.close(4001,'Renew session');return}
    if(typeof raw!=='string'||raw.length>220){ws.close(1008,'Invalid');return}
    if(t-info.period>=1000){info.period=t;info.count=0}
    if(++info.count>42){ws.close(4008,'Too many inputs');return}
    ws.serializeAttachment(info)
    if(raw==='ping'){this.send(ws,{op:'pong',t});return}
    let m
    try{m=JSON.parse(raw)}catch{return}
    if(!validCommand(m)||m.n<=info.last)return
    info.last=m.n
    const users=this.peers(ws,t),p=pose(info.p,t),changed=[p],others=users.map(u=>u.p)
    let hits=[],ok=true
    if(users.length)info.target=null
    if(info.target){
      info.target=pose(info.target,t)
      others.push(info.target)
    }
    if(m.a==='practice'){
      info.target=info.target||users.length||!p.hp?null:
        {...createFighter('dummy','練習用の的',[],t),x:p.x+p.face*82,y:p.y}
    }else if(m.a==='move')steer(p,m.x,m.y,t)
    else{
      ok=begin(p,m.a,others,t)
      if(ok&&m.a!=='jump'){
        const score=p.score
        hits=strike(p,others,t)
        if(info.target){
          p.score=score
          info.target.force=null
          if(!info.target.hp)info.target.home={x:info.target.x,y:info.target.y,face:1}
        }
        const ids=new Set(hits.map(h=>h.id))
        for(const u of users)if(ids.has(u.p.id)){
          u.info.p=u.p
          u.socket.serializeAttachment(u.info)
          changed.push(u.p)
        }
      }
    }
    info.p=p
    ws.serializeAttachment(info)
    const data={op:'update',t,players:changed,hits,ack:info.last,by:p.id,action:ok?m.a:null}
    if(!users.length)data.target=info.target||null
    const msg=JSON.stringify(data)
    this.send(ws,msg)
    if(ok)for(const u of users)this.send(u.socket,msg)
  }
  webSocketClose(ws,code,reason){
    const info=ws.deserializeAttachment(),t=Date.now()
    if(info?.p&&!info.replaced){
      const p=pose(info.p,t)
      steer(p,0,0,t)
      this.recent.set(info.tag,{p,until:t+45000})
      const msg=JSON.stringify({op:'leave',id:p.id,t})
      for(const u of this.peers(ws,t))this.send(u.socket,msg)
    }
    if(ws.readyState===2)try{ws.close(code===1000?1000:1001)}catch{}
  }
  webSocketError(ws){try{ws.close(1011,'Connection error')}catch{}}
}
