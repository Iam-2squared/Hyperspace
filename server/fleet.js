import {BLOCK,DURABILITY,openGround,inside,touches,tileKey,firstBlock,closeBlocks} from '../src/terrain.js'
import {createFighter,pose,steer,dash,equip,begin,strike,launch,contact,impact,validCommand,moveFor,shotX} from '../src/battle.js'

// Hibernation-safe socket attachments hold player state. Flight timers are
// active only while a shot is in the air. No KGS identifier goes on the wire.
export class Fleet {
  constructor(ctx){
    this.ctx=ctx;this.recent=new Map()
    this.flights=new Map();this.next=null;this.timer=null
    this.tiles=new Map()
    // Only the shared construction survives an empty room or a fresh isolate.
    // The DO's output gate commits each change before its broadcast leaves.
    if(ctx.storage)ctx.blockConcurrencyWhile(async()=>{
      const stored=await ctx.storage.list({prefix:'block:'})
      for(const tile of stored.values())this.tiles.set(tileKey(tile.i,tile.j),tile)
    })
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
      users.push({socket,info,p:pose(info.p,t,this.tiles)})
    }
    return users
  }
  edit(p,others,m){
    const {i,j}=m,tile=this.tiles.get(tileKey(i,j))
    if(!p.hp||Math.abs((i+.5)*BLOCK-p.x)>8192||Math.abs((j+.5)*BLOCK-p.y)>8192)return null
    if(m.a==='chip')return tile?{i,j,hp:tile.hp-1}:null
    if(tile||[p,...others].some(q=>q.hp&&touches(m,q)))return null
    return {i,j,hp:DURABILITY}
  }
  updateTiles(changes,users,data,t){
    if(!changes.length)return
    data.tiles=changes
    const geometry=changes.some(b=>b.hp!==1)
    if(geometry)for(const u of users){
      if(u.info.target)u.info.target=pose(u.info.target,t,this.tiles)
    }
    for(const b of changes){
      const key=tileKey(b.i,b.j)
      if(b.hp){
        this.tiles.set(key,b)
        this.ctx.storage?.put('block:'+key,b)
      }else{
        this.tiles.delete(key)
        this.ctx.storage?.delete('block:'+key)
      }
    }
    if(!geometry)return
    // Advance against the old geometry first. Never allow a new wall to
    // retroactively stop an earlier dash or a missing floor to rewind a fall.
    data.players=[]
    for(const u of users){
      const p=u.info.p=pose(u.p,t,this.tiles)
      if(u.info.target)data.target=u.info.target=pose(u.info.target,t,this.tiles)
      u.socket.serializeAttachment(u.info)
      data.players.push(p)
    }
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
      const def=moveFor(s.weapon,s.kind)
      const x=shotX(s,t)
      const wall=firstBlock(this.tiles,x,s.y+39,s.face,def.reach-Math.abs(x-s.x))
      if(wall){
        const at=t+Math.ceil(Math.max(0,wall.gap-def.radius)*1000/def.speed)
        if(at<this.next.at)this.next={at,id,wall:wall.tile}
      }
      const consider=q=>{
        if(f.hit.has(q.id))return
        const at=contact(s,q,t,this.tiles)
        if(at<this.next.at)this.next={at,id,victim:q.id}
      }
      for(const u of users)consider(u.p)
      if(owner.info.target)consider(pose(owner.info.target,t,this.tiles))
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
      const {at,id,victim,wall}=this.next
      const f=this.flights.get(id)
      if(f)this.resolve(f,victim,at,wall)
      this.plan(at)
    }
  }
  resolve(f,victim,t,wall){
    const s=f.shot,users=this.peers(null,t)
    const source=users.find(u=>u.p.id===s.by),other=users.find(u=>u.p.id===victim)
    if(!source){this.flights.delete(s.id);return}
    const {p,info}=source
    if(wall){
      this.flights.delete(s.id)
      const hp=s.kind==='skill'?0:wall.hp-1
      const data={op:'update',t,players:[],stop:s.id,action:'wall'}
      this.updateTiles([{...wall,hp}],users,data,t)
      if(info.target)data.target=info.target
      const msg=JSON.stringify(data)
      for(const u of users)this.send(u.socket,msg)
      return
    }
    const q=other?.p||(victim==='dummy'&&info.target?pose(info.target,t,this.tiles):null)
    const first=f.hit.size===0
    f.hit.add(victim)
    if(!q?.hp||q.safe>t)return
    const score=p.score
    const hit=impact(p,q,users.map(u=>u.p).filter(r=>r.id!==p.id),t,s,first,this.tiles)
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
    p=p?pose(p,t,this.tiles):createFighter(crypto.randomUUID(),who.name,fighters,t,this.tiles)
    if(inside(this.tiles,p.x,p.y)){
      p.x=openGround(this.tiles,p.x);p.y=0;p.vy=0;p.grounded=true;p.jumps=0;p.leap=null;p.force=null
    }
    p.name=who.name
    steer(p,0,t)
    ws.serializeAttachment({tag:who.tag,until:who.until,p,last:0,period:t,count:0})
    this.plan(t)
    const shots=Array.from(this.flights.values(),f=>f.shot)
    const tiles=Array.from(this.tiles.values())
    this.send(ws,{op:'ready',t,id:p.id,players:[p,...fighters],shots,tiles,until:who.until})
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
    const users=this.peers(ws,t),p=pose(info.p,t,this.tiles),changed=[p],others=users.map(u=>u.p)
    let hits=[],ok=true,shot,changes=[]
    if(users.length)info.target=null
    if(info.target){
      info.target=pose(info.target,t,this.tiles)
      others.push(info.target)
    }
    if(m.a==='build'||m.a==='chip'){
      const b=this.edit(p,others,m)
      if(b)changes.push(b)
      else ok=false
    }else if(m.a==='practice'){
      info.target=info.target||users.length||!p.hp?null:
        {...createFighter('dummy','練習用の的',[],t),x:openGround(this.tiles,p.x+p.face*82)}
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
          hits=strike(p,others,t,this.tiles)
          const reach=moveFor(p.swing.weapon,m.a).reach
          if(m.a==='ultimate'){
            changes=closeBlocks(this.tiles,p,reach).map(b=>({...b,hp:0}))
          }else{
            const wall=firstBlock(this.tiles,p.x,p.y+39,p.swing.face,reach)
            if(wall)changes.push({...wall.tile,hp:wall.tile.hp-1})
          }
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
    if(!ok&&m.a==='build')data.blocked=true
    if(changes.length)this.updateTiles(changes,[{socket:ws,info,p},...users],data,t)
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
      const p=pose(info.p,t,this.tiles)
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
