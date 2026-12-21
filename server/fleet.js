import {BLOCK,EDGE,DURABILITY,openSpot,inside,touches,tileKey,firstBlock,closeBlocks,nextHour} from '../src/terrain.js'
import {RoomStore} from './storage.js'
import {STRIDE,createFighter,pose,steer,dash,rush,focus,drop,equip,begin,strike,launch,contact,impact,validCommand,moveFor,shotX} from '../src/battle.js'

// One deadline timer for projectiles and active attack holds, none while idle.
// Hibernation-safe socket attachments hold player state.
export class Fleet {
  constructor(ctx){
    this.ctx=ctx;this.recent=new Map()
    this.flights=new Map();this.holds=new Map();this.next=null;this.timer=null
    this.store=new RoomStore(ctx)
    this.tiles=this.store.tiles
    // A sleeping room need not load the world to respond to idle keepalives.
    ctx.setWebSocketAutoResponse?.(new WebSocketRequestResponsePair('keep','{"op":"alive"}'))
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
  edit(p,others,m,tag){
    const {i,j}=m,tile=this.tiles.get(tileKey(i,j))
    if(!p.hp||Math.abs((i+.5)*BLOCK-p.x)>8192||Math.abs((j+.5)*BLOCK-p.y)>8192)return null
    if(m.a==='chip'){
      if(!tile)return null
      const owner=this.store.owners.get(tileKey(i,j))
      // Legacy squares have no recorded author. They can still be cleared.
      return {i,j,hp:!owner||owner===tag?0:tile.hp-1}
    }
    if(tile||[p,...others].some(q=>q.hp&&touches(m,q)))return null
    return {i,j,hp:DURABILITY}
  }
  updateTiles(changes,users,data,t){
    const reset=data.action==='reset'
    if(!changes.length&&!reset)return
    if(!reset)data.tiles=changes
    const geometry=reset||changes.some(b=>b.hp!==1)
    if(geometry)for(const u of users){
      if(u.info.target)u.info.target=pose(u.info.target,t,this.tiles)
    }
    if(reset)this.store.resetTerrain()
    else this.store.apply(changes,data.action==='build'?users[0].info.tag:null,t)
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
  alarm(){
    const now=Date.now()
    this.advance(now)
    if(this.store.until>now)return this.ctx.storage.setAlarm(this.store.until)
  }
  clearBuildings(at){
    if(!this.tiles.size){this.store.resetTerrain();return}
    const users=this.peers(null,at)
    for(const [tag,r] of this.recent){
      if(r.until<=at)this.recent.delete(tag)
      else r.p=pose(r.p,at,this.tiles)
    }
    // One small message per connection, regardless of the number of blocks.
    const data={op:'update',action:'reset',t:at,players:[]}
    this.updateTiles([],users,data,at)
    const msg=JSON.stringify(data)
    for(const u of users)this.send(u.socket,msg)
  }
  // Wake at the earliest predicted hit or expiry. A turn, jump, dash,
  // weapon action, join or departure invalidates the previous prediction.
  plan(t){
    clearTimeout(this.timer);this.timer=null;this.next=null
    const users=this.flights.size?this.peers(null,t):[]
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
    for(const [id,h] of this.holds){
      if(h.socket.readyState!==1||h.at>=h.until){this.holds.delete(id);continue}
      if(!this.next||h.at<this.next.at)this.next={at:h.at,repeat:id}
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
    while((this.next&&this.next.at<=t)||(this.store.until&&this.store.until<=t)){
      // Expiry wins ties. A late alarm must not erase new-hour construction
      // or let a projectile collide with a wall which has already disappeared.
      const until=this.store.until
      if(until&&until<=t&&(!this.next||this.next.at>=until)){
        this.clearBuildings(until)
        this.plan(until)
        continue
      }
      const {at,id,victim,wall,repeat}=this.next
      const f=this.flights.get(id)
      if(f)this.resolve(f,victim,at,wall)
      if(repeat){
        const hold=this.holds.get(repeat)
        this.holds.delete(repeat)
        if(hold&&hold.socket.readyState===1&&at<hold.until){
          const info=hold.socket.deserializeAttachment()
          if(info?.p?.hp&&!info.replaced&&info.p.id===repeat&&info.until>at){
            this.command(hold.socket,info,{a:'attack'},at,hold)
          }
        }
      }
      this.plan(at)
    }
  }
  resolve(f,victim,t,wall){
    const s=f.shot,users=this.peers(null,t)
    const source=users.find(u=>u.p.id===s.by),other=users.find(u=>u.p.id===victim)
    if(!source){this.flights.delete(s.id);return}
    const {p,info}=source
    if(wall){
      const hp=s.kind==='attack'?wall.hp-1:0
      const data={op:'update',t,players:[],action:'wall'}
      if((f.passed||0)<(moveFor(s.weapon,s.kind).walls||0))f.passed=(f.passed||0)+1
      else{this.flights.delete(s.id);data.stop=s.id}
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
      if(hit.ko)this.store.score(info.tag,p.score)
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
        this.holds.delete(p.id)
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
      Object.assign(p,openSpot(this.tiles,p.x))
      p.vy=0;p.grounded=true;p.jumps=0;p.leap=null;p.force=null
    }
    p.name=who.name;p.focus=p.chain=null
    p.score=Math.max(p.score,this.store.scores.get(who.tag)||0)
    steer(p,0,t)
    ws.serializeAttachment({tag:who.tag,until:who.until,p,last:0,period:t,count:0})
    this.plan(t)
    const shots=Array.from(this.flights.values(),f=>f.shot)
    const tiles=Array.from(this.tiles,([k,b])=>this.store.owners.get(k)===who.tag?{...b,mine:true}:b)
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
    if(raw==='ping'||raw==='keep'){
      ws.serializeAttachment(info)
      this.send(ws,raw==='ping'?{op:'pong',t}:{op:'alive'});return
    }
    let m
    try{m=JSON.parse(raw)}catch{}
    if(!validCommand(m)||m.n<=info.last){ws.serializeAttachment(info);return}
    info.last=m.n
    this.command(ws,info,m,t)
  }
  command(ws,info,m,t,repeat=null){
    const users=this.peers(ws,t),p=pose(info.p,t,this.tiles),changed=[p],others=users.map(u=>u.p)
    let hits=[],ok=true,shot,changes=[]
    // Only real input extends the leases. A missing release or lost client
    // can never keep a fighter running or attacking indefinitely.
    const held=this.holds.get(p.id)
    if(!repeat){
      if(p.mx)p.walkEnd=t+STRIDE
      if(held)held.until=Math.min(t+STRIDE,info.until)
    }
    if(users.length)info.target=null
    if(info.target){
      info.target=pose(info.target,t,this.tiles)
      others.push(info.target)
    }
    if((m.a==='build'||m.a==='chip')&&m.until!==undefined&&m.until!==nextHour(t)){
      // A late tap from the previous hour cannot edit the new board.
      ok=false
    }else if(m.a==='build'||m.a==='chip'){
      const seen=new Set()
      for(const [i,j] of [[m.i,m.j],...(m.more||[])]){
        const key=tileKey(i,j)
        if(seen.has(key))continue
        seen.add(key)
        const b=this.edit(p,others,{a:m.a,i,j},info.tag)
        if(b)changes.push(b)
      }
      ok=changes.length>0
    }else if(m.a==='release'||m.a==='practice'){
      this.holds.delete(p.id)
      if(m.a==='practice'){
        const x=Math.abs(p.x+p.face*82)>EDGE?p.x-p.face*82:p.x+p.face*82
        info.target=info.target||users.length||!p.hp?null:
          {...createFighter('dummy','練習用の的',[],t),...openSpot(this.tiles,x)}
      }
    }else if(m.a==='move')steer(p,m.x,t)
    else if(m.a==='dash')ok=dash(p,m.x,t)
    else if(m.a==='drop')ok=drop(p)
    else if(m.a==='focus'){
      this.holds.delete(p.id)
      ok=focus(p,t)
    }else if(m.a==='cancel')p.focus=null
    else if(m.a==='equip')ok=equip(p,m.weapon)
    else{
      if(m.a==='skill'||m.a==='ultimate'||m.a==='rush')this.holds.delete(p.id)
      ok=m.a==='rush'?rush(p,m.x,t):begin(p,m.a,others,t)
      if(!ok&&m.a==='skill'&&p.focus){
        // A rejected release must still clear the charge on every screen.
        p.focus=null;m.a='cancel';ok=true
      }
      if((repeat||(m.a==='attack'&&m.hold===true))&&p.hp&&p.ready>t){
        this.holds.set(p.id,{socket:ws,at:p.ready,until:repeat?.until??Math.min(t+STRIDE,info.until)})
      }
      if(ok&&m.a!=='jump'&&m.a!=='cancel'){
        shot=launch(p,repeat?'auto':m.n)
        if(shot)this.flights.set(shot.id,{shot,hit:new Set()})
        else{
          const score=p.score
          hits=strike(p,others,t,this.tiles)
          const {reach,breaks}=moveFor(p.swing.weapon,m.a)
          if(m.a==='ultimate'){
            changes=closeBlocks(this.tiles,p,reach).map(b=>({...b,hp:0}))
          }else{
            const wall=firstBlock(this.tiles,p.x,p.y+39,p.swing.face,reach)
            if(wall)changes.push({...wall.tile,hp:breaks?0:wall.tile.hp-1})
          }
          if(info.target){
            p.score=score
            this.trainingTarget(info.target)
          }
          if(p.score>score)this.store.score(info.tag,p.score)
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
    const data={op:'update',t,players:changed,hits,by:p.id,action:ok?m.a:null}
    if(repeat)data.auto=true
    else data.ack=info.last
    if(shot)data.shot=shot
    if(!ok&&m.a==='build'&&!m.more&&(m.until===undefined||m.until===nextHour(t)))data.blocked=true
    if(changes.length)this.updateTiles(changes,[{socket:ws,info,p},...users],data,t)
    if(data.players===changed)ws.serializeAttachment(info)
    if(!users.length)data.target=info.target||null
    const msg=JSON.stringify(data)
    this.send(ws,msg)
    if(ok)for(const u of users)this.send(u.socket,msg)
    if(!repeat&&(this.next||this.holds.size||this.flights.size))this.plan(t)
  }
  webSocketClose(ws,code,reason){
    const t=Date.now()
    this.advance(t)
    const info=ws.deserializeAttachment()
    if(info?.p&&!info.replaced){
      const p=pose(info.p,t,this.tiles)
      p.focus=p.chain=null
      steer(p,0,t)
      this.holds.delete(p.id)
      this.recent.set(info.tag,{p,until:t+45000})
      for(const [id,f] of this.flights)if(f.shot.by===p.id)this.flights.delete(id)
      const msg=JSON.stringify({op:'leave',id:p.id,t})
      const others=this.peers(ws,t)
      for(const u of others)this.send(u.socket,msg)
      if(!others.length)this.store.flush()
      this.plan(t)
    }
    if(ws.readyState===2)try{ws.close(code===1000?1000:1001)}catch{}
  }
  webSocketError(ws){try{ws.close(1011,'Connection error')}catch{}}
}
