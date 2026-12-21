import {EDGE,boundX,inside,tileKey,nextHour} from './terrain.js'
import {STRIDE,clamp,pose,steer,begin,launch,dash,rush,focus,drop,equip,shotX} from './battle.js'

// Predict the server time at which an input arrives. Wall-clock adjustments
// and periodic ping corrections must never restart an in-progress jump.
export function movementClock(read=()=>performance.now()){
  let last=read(),offset=Date.now()-last,target=offset,lag=0,first=true
  function now(){
    const n=read(),step=Math.max(0,n-last)*.055
    offset+=clamp(target-offset,-step,step)
    last=n
    return n+offset
  }
  return {
    now,
    reset(t){last=read();offset=target=t-last;lag=0;first=true},
    pong(t,rtt,idle){
      const sample=clamp(rtt,0,300)
      lag=first?sample:lag*.8+sample*.2
      // The echo is already one return trip old. Allow another trip for
      // local predictions to reach the server.
      target=t+lag-read()
      if(first&&idle)offset=target
      first=false
    },
    remote(t){return t-lag}
  }
}

// Only inputs go up the wire. Reapply unacknowledged commands for immediate
// controls while reconciling health, positions and timers with the room.
export function world(events){
  const players=new Map(),shots=new Map(),tiles=new Map(),clock=movementClock()
  let ws,alive=false,me='',sequence=0,pending=[],ahead=null,blend=null,lastPing=0
  let renew,watchdog,heartbeat,retry,attempt=0,lastInput=0,lastReply=0
  let terrainUntil=0,clearedAt=0
  const now=clock.now
  function resetTerrain(at){
    if(at<=clearedAt)return
    clearedAt=at;terrainUntil=0
    pending=pending.filter(({m})=>!m.until||m.until>at)
    // Preserve the height on the old floor until the exact removal time.
    // Predict locally if a sleeping server's alarm reaches the tab late.
    if(tiles.size){
      for(const [id,p] of players)players.set(id,pose(p,at,tiles))
      if(ahead)ahead=pose(ahead,at,tiles)
      tiles.clear()
    }
    events.resetTerrain()
  }
  const others=t=>Array.from(players.values()).filter(p=>p.id!==me).map(p=>pose(p,t,tiles))
  function displayed(t){
    const p=pose(ahead,t,tiles)
    if(!blend)return p
    const u=clamp((t-blend.t)/blend.ms)
    if(u>=1){blend=null;return p}
    const left=1-u*u*(3-2*u)
    const x=boundX(p.x+blend.dx*left),y=clamp(p.y+blend.dy*left,p.grounded?p.y:0,EDGE)
    if(!inside(tiles,x,y)){p.x=x;p.y=y}
    return p
  }
  function reconcile(previous,t){
    blend=null
    if(!previous||!previous.hp||!ahead.hp)return
    const current=pose(ahead,t,tiles)
    const dx=previous.x-current.x,dy=previous.y-current.y
    const error=Math.hypot(dx,dy)
    if(error>.25&&error<210)blend={dx,dy,t,ms:Math.min(158,76+error)}
  }
  function predict(p,m,t,initial=false){
    const next=pose(p,t,tiles)
    if(next.mx)next.walkEnd=t+STRIDE
    if(m.a==='move')steer(next,m.x,t)
    else if(m.a==='equip')equip(next,m.weapon)
    else if(m.a==='dash')dash(next,m.x,t)
    else if(m.a==='focus')focus(next,t)
    else if(m.a==='cancel')next.focus=null
    else if(m.a==='drop')drop(next)
    else if(m.a!=='release'&&m.a!=='practice'&&m.a!=='build'&&m.a!=='chip'){
      const accepted=m.a==='rush'?rush(next,m.x,t):begin(next,m.a,others(t),t)
      if(initial&&accepted&&m.a!=='jump'){
        const shot=launch(next,m.n)
        if(shot)shots.set('local/'+m.n,shot)
      }
    }
    return next
  }
  function input(a,x=0){
    if(!me||!ahead||ws?.readyState!==1)return
    const m={a,n:++sequence},t=now()
    if(a==='build'||a==='chip'){m.i=x.i;m.j=x.j;m.until=nextHour(t)}
    if(a==='build'&&x.more)m.more=x.more
    if(a==='equip')m.weapon=x
    if(a==='attack'&&x===true)m.hold=true
    if(a==='move'||a==='dash'||a==='rush')m.x=x
    lastInput=performance.now()
    pending.push({m,t,sent:lastInput})
    ahead=predict(ahead,m,t,true)
    ws.send(JSON.stringify(m))
  }
  function disconnect(){
    clearTimeout(watchdog);clearTimeout(renew);clearTimeout(retry);clearInterval(heartbeat)
    const old=ws;ws=null
    if(old){old.onclose=old.onmessage=null;old.close(1000)}
    players.clear();shots.clear();tiles.clear();me='';sequence=terrainUntil=clearedAt=0;pending=[];ahead=blend=null
  }
  function connect(){
    disconnect()
    if(!alive)return
    const url=new URL('/api/world',location.href)
    url.protocol=url.protocol==='https:'?'wss:':'ws:'
    const socket=ws=new WebSocket(url)
    lastPing=performance.now()
    watchdog=setTimeout(()=>socket.close(),10000)
    socket.onmessage=({data})=>{
      if(ws!==socket)return
      const msg=JSON.parse(data)
      lastReply=performance.now()
      clearTimeout(watchdog)
      if(msg.op==='alive')return
      if(msg.op==='pong'){
        clock.pong(msg.t,lastReply-lastPing,sequence===0)
        return
      }
      if(msg.op==='leave'){
        players.delete(msg.id)
        for(const [id,s] of shots)if(s.by===msg.id)shots.delete(id)
        events.count()
        return
      }
      if(msg.op==='ready'){
        me=msg.id;clock.reset(msg.t);attempt=0
        for(const s of msg.shots||[])shots.set(s.id,s)
        function ping(frame){
          if(socket.readyState!==1)return
          lastPing=performance.now();socket.send(frame)
          clearTimeout(watchdog);watchdog=setTimeout(()=>socket.close(4000),8500)
        }
        // One timed echo at join. Normal action replies keep the clock in
        // sync, and idle probes are answered by Cloudflare without waking JS.
        ping('ping')
        heartbeat=setInterval(()=>{
          if(!document.hidden&&performance.now()-lastReply>=55000)ping('keep')
        },15000)
        renew=setTimeout(()=>socket.close(4001),Math.max(1500,msg.until-msg.t-3000))
      }
      if(!me)return
      const t=now()
      const previous=ahead&&msg.players.some(p=>p.id===me)?displayed(t):null
      if(msg.action==='reset')resetTerrain(msg.t)
      if(msg.tiles&&msg.t>=clearedAt){
        for(const b of msg.tiles){
          const key=tileKey(b.i,b.j)
          if(b.hp){
            if((msg.action==='build'&&msg.by===me)||tiles.get(key)?.mine)b.mine=true
            tiles.set(key,b)
          }else tiles.delete(key)
        }
        terrainUntil=tiles.size?nextHour(msg.t):0
        if(msg.op!=='ready')events.terrain(msg.tiles,t)
      }
      if(msg.blocked)events.blocked()
      if(msg.by===me&&msg.auto&&msg.action==='attack')events.swing(msg.players[0].weapon)
      if(msg.by===me&&msg.ack!=null){
        const item=pending.find(item=>item.m.n===msg.ack)
        if(item&&lastReply-lastPing>5000&&lastReply-item.sent<300){
          clock.pong(msg.t,lastReply-item.sent,false)
          lastPing=lastReply
        }
        pending=pending.filter(item=>item.m.n>msg.ack)
        const key='local/'+msg.ack,preview=shots.get(key)
        if(preview&&msg.shot&&preview.face===msg.shot.face){
          // Ease out the local head start instead of pulling the blade back
          // by a network round trip when the confirmed shot arrives.
          msg.shot.correction={t,x:shotX(preview,t)-shotX(msg.shot,t)}
        }
        shots.delete(key)
      }
      if(msg.shot)shots.set(msg.shot.id,msg.shot)
      if(msg.stop)shots.delete(msg.stop)
      if(msg.target)players.set('dummy',msg.target)
      else players.delete('dummy')
      for(const p of msg.players){
        players.set(p.id,p)
        if(p.id===me){
          ahead=p
          for(const item of pending)ahead=predict(ahead,item.m,Math.max(item.t,p.t))
          reconcile(previous,t)
        }
      }
      if(msg.op==='ready')events.ready()
      events.count()
      if(msg.hits?.length)events.damage(msg)
    }
    socket.onclose=async e=>{
      if(ws!==socket)return
      const joined=!!me
      disconnect()
      if(!alive)return
      if(e.code===4002){
        alive=false;events.replaced();return
      }
      events.wait()
      if(!joined&&attempt<=1){
        try{await events.check()}catch(error){
          if(error.status===401&&alive&&!ws){alive=false;events.expired();return}
        }
      }
      if(!alive||ws)return
      if(++attempt>5){alive=false;events.offline();return}
      retry=setTimeout(connect,e.code===4001?100:Math.min(5500,attempt*1200))
    }
  }
  function tileCommand({i,j}){
    return pending.findLast(({m})=>(m.i===i&&m.j===j)||m.more?.some(([x,y])=>x===i&&y===j))?.m
  }
  const occupied=b=>tiles.has(tileKey(b.i,b.j))||tileCommand(b)?.a==='build'
  return {
    get me(){return me},get lastInput(){return lastInput},now,players,tiles,input,occupied,
    paint(cells){
      // Strokes can only build. Never turn a repeated sample into a removal.
      const [first,...rest]=cells.filter(b=>!occupied(b))
      if(first)input('build',{...first,more:rest.map(b=>[b.i,b.j])})
    },
    tapTile(tile){
      // A second tap may arrive while the first placement is still in flight.
      // Keep the two intents in wire order, without falling through to rebuild.
      const {i,j}=tile
      const cmd=tileCommand(tile)
      if(cmd?.a==='chip'&&tiles.get(tileKey(i,j))?.mine)return
      input(cmd?.a==='build'||tiles.has(tileKey(i,j))?'chip':'build',tile)
    },
    self(t){return ahead?pose(ahead,t,tiles):null},
    get count(){return players.size-Number(players.has('dummy'))},
    open(){alive=true;attempt=0;connect()},
    close(){alive=false;disconnect()},
    projectiles(t){
      for(const [id,s] of shots)if(t>=s.end)shots.delete(id)
      return shots.values()
    },
    frames(t){
      if(terrainUntil&&t>=terrainUntil)resetTerrain(terrainUntil)
      return ahead?[displayed(t),...others(clock.remote(t))]:[]
    }
  }
}
