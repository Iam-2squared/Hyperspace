import {createFighter,pose,steer,dash,equip,begin,strike,launch,contact,impact,validCommand} from '../src/battle.js'

// Hibernation-safe socket attachments hold player state. Flight timers are
// active only while a shot is in the air. No KGS identifier goes on the wire.
export class Fleet {
  constructor(ctx){
    this.ctx=ctx;this.recent=new Map()
    this.flights=new Map();this.next=null;this.timer=null
  }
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
      if(info.replaced)continue
      users.push({socket,info,p:pose(info.p,t)})
    }
    return users
  }
  // Wake at the earliest predicted hit or expiry. A turn, jump, dash,
  // weapon action, join or departure invalidates the previous prediction.
  plan(t){
    clearTimeout(this.timer);this.timer=null;this.next=null
    if(!this.flights.size)return
    const users=this.peers(null,t)
    for(const [id,f] of this.flights){
      const s=f.shot,owner=users.find(u=>u.p.id===s.by)
      if(!owner||s.end<=t){this.flights.delete(id);continue}
      if(!this.next||s.end<this.next.at)this.next={at:s.end}
      const consider=q=>{
        if(f.hit.has(q.id))return
        const at=contact(s,q,t)
        if(at<this.next.at)this.next={at,id,victim:q.id}
      }
      for(const u of users)consider(u.p)
      if(owner.info.target)consider(pose(owner.info.target,t))
    }
    if(!this.next)return
    const wake=()=>{
      const now=Date.now()
      if(!this.next)return
      if(now<this.next.at){this.timer=setTimeout(wake,this.next.at-now);return}
      this.advance(now)
    }
    this.timer=setTimeout(wake,Math.max(0,this.next.at-Date.now()))
  }
  advance(t){
    // A delayed timer must settle earlier contacts before a new input can
    // change the trajectories, including simultaneous piercing hits.
    while(this.next&&this.next.at<=t){
      const {at,id,victim}=this.next
      const f=this.flights.get(id)
      if(f)this.resolve(f,victim,at)
      this.plan(at)
    }
  }
  resolve(f,victim,t){
    const s=f.shot,users=this.peers(null,t)
    const source=users.find(u=>u.p.id===s.by),other=users.find(u=>u.p.id===victim)
    if(!source){this.flights.delete(s.id);return}
    const {p,info}=source
    const q=other?.p||(victim==='dummy'&&info.target?pose(info.target,t):null)
    const first=f.hit.size===0
    f.hit.add(victim)
    if(!q?.hp||q.safe>t)return
    const score=p.score
    const hit=impact(p,q,users.map(u=>u.p).filter(r=>r.id!==p.id),t,s,first)
    const data={op:'update',t,players:[p],by:p.id,hits:[hit],action:'impact'}
    if(s.kind==='attack'){this.flights.delete(s.id);data.stop=s.id}
    if(other){
      other.info.p=q
      other.socket.serializeAttachment(other.info)
      data.players.push(q)
    }else{
      p.score=score
      info.target=data.target=this.trainingTarget(q)
    }
    info.p=p
    source.socket.serializeAttachment(info)
    const msg=JSON.stringify(data)
    for(const u of users)this.send(u.socket,msg)
  }
  trainingTarget(q){
    q.force=null
    if(!q.hp)q.home={x:q.x,y:0,face:1}
    return q
  }
  join(ws,who){
    const t=Date.now()
    this.advance(t)
    const users=this.peers(ws,t),others=[]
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
    steer(p,0,t)
    ws.serializeAttachment({tag:who.tag,until:who.until,p,last:0,period:t,count:0})
    this.plan(t)
    const shots=Array.from(this.flights.values(),f=>f.shot)
    this.send(ws,{op:'ready',t,id:p.id,players:[p,...fighters],shots,until:who.until})
    const msg=JSON.stringify({op:'update',t,players:[p]})
    for(const u of others)this.send(u.socket,msg)
  }
  webSocketMessage(ws,raw){
    const t=Date.now()
    this.advance(t)
    const info=ws.deserializeAttachment()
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
    let hits=[],ok=true,shot
    if(users.length)info.target=null
    if(info.target){
      info.target=pose(info.target,t)
      others.push(info.target)
    }
    if(m.a==='practice'){
      info.target=info.target||users.length||!p.hp?null:
        {...createFighter('dummy','練習用の的',[],t),x:p.x+p.face*82}
    }else if(m.a==='move')steer(p,m.x,t)
    else if(m.a==='dash')ok=dash(p,m.x,t)
    else if(m.a==='equip')ok=equip(p,m.weapon)
    else{
      ok=begin(p,m.a,others,t)
      if(ok&&m.a!=='jump'){
        shot=launch(p,m.n)
        if(shot)this.flights.set(shot.id,{shot,hit:new Set()})
        else{
          const score=p.score
          hits=strike(p,others,t)
          if(info.target){
            p.score=score
            this.trainingTarget(info.target)
          }
          const ids=new Set(hits.map(h=>h.id))
          for(const u of users)if(ids.has(u.p.id)){
            u.info.p=u.p
            u.socket.serializeAttachment(u.info)
            changed.push(u.p)
          }
        }
      }
    }
    info.p=p
    ws.serializeAttachment(info)
    const data={op:'update',t,players:changed,hits,ack:info.last,by:p.id,action:ok?m.a:null}
    if(shot)data.shot=shot
    if(!users.length)data.target=info.target||null
    const msg=JSON.stringify(data)
    this.send(ws,msg)
    if(ok){
      for(const u of users)this.send(u.socket,msg)
      if(this.flights.size)this.plan(t)
    }
  }
  webSocketClose(ws,code,reason){
    const t=Date.now()
    this.advance(t)
    const info=ws.deserializeAttachment()
    if(info?.p&&!info.replaced){
      const p=pose(info.p,t)
      steer(p,0,t)
      this.recent.set(info.tag,{p,until:t+45000})
      for(const [id,f] of this.flights)if(f.shot.by===p.id)this.flights.delete(id)
      const msg=JSON.stringify({op:'leave',id:p.id,t})
      for(const u of this.peers(ws,t))this.send(u.socket,msg)
      this.plan(t)
    }
    if(ws.readyState===2)try{ws.close(code===1000?1000:1001)}catch{}
  }
  webSocketError(ws){try{ws.close(1011,'Connection error')}catch{}}
}
