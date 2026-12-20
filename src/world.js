import {pose,steer,begin,launch,dash,equip,shotX} from './battle.js'

// Only inputs go up the wire. Reapply unacknowledged commands for immediate
// controls while reconciling health, positions and timers with the room.
export function world(events){
  const players=new Map(),shots=new Map()
  let ws,alive=false,me='',sequence=0,pending=[],ahead=null,skew=0,lastPing=0
  let renew,watchdog,heartbeat,retry,attempt=0
  const now=()=>Date.now()+skew
  const others=t=>Array.from(players.values()).filter(p=>p.id!==me).map(p=>pose(p,t))
  function predict(p,m,t,initial=false){
    const next=pose(p,t)
    if(m.a==='move')steer(next,m.x,t)
    else if(m.a==='equip')equip(next,m.weapon)
    else if(m.a==='dash')dash(next,m.x,t)
    else if(m.a!=='practice'){
      const accepted=begin(next,m.a,others(t),t)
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
    if(a==='equip')m.weapon=x
    if(a==='move'||a==='dash')m.x=x
    pending.push({m,t})
    ahead=predict(ahead,m,t,true)
    ws.send(JSON.stringify(m))
  }
  function disconnect(){
    clearTimeout(watchdog);clearTimeout(renew);clearTimeout(retry);clearInterval(heartbeat)
    const old=ws;ws=null
    if(old){old.onclose=old.onmessage=null;old.close(1000)}
    players.clear();shots.clear();me='';sequence=0;pending=[];ahead=null
  }
  function connect(){
    disconnect()
    if(!alive)return
    const url=new URL('/api/world',location.href)
    url.protocol=url.protocol==='https:'?'wss:':'ws:'
    const socket=ws=new WebSocket(url)
    lastPing=Date.now()
    watchdog=setTimeout(()=>socket.close(),10000)
    socket.onmessage=({data})=>{
      if(ws!==socket)return
      const msg=JSON.parse(data)
      if(msg.op==='pong'){
        clearTimeout(watchdog)
        const correction=msg.t+(Date.now()-lastPing)*.5-Date.now()
        if(Math.abs(skew-correction)>8)skew=correction
        return
      }
      if(msg.op==='leave'){
        players.delete(msg.id)
        for(const [id,s] of shots)if(s.by===msg.id)shots.delete(id)
        events.count()
        return
      }
      if(msg.op==='ready'){
        clearTimeout(watchdog)
        me=msg.id;skew=msg.t-Date.now();attempt=0
        for(const s of msg.shots||[])shots.set(s.id,s)
        function ping(){
          if(socket.readyState!==1)return
          lastPing=Date.now();socket.send('ping')
          clearTimeout(watchdog);watchdog=setTimeout(()=>socket.close(),8500)
        }
        ping()
        heartbeat=setInterval(ping,22500)
        renew=setTimeout(()=>socket.close(4001),Math.max(1500,msg.until-msg.t-3000))
      }
      if(!me)return
      if(msg.by===me&&msg.ack!=null){
        pending=pending.filter(item=>item.m.n>msg.ack)
        const key='local/'+msg.ack,preview=shots.get(key)
        if(preview&&msg.shot&&preview.face===msg.shot.face){
          // Ease out the local head start instead of pulling the blade back
          // by a network round trip when the confirmed shot arrives.
          const t=now()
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
        }
      }
      if(msg.op==='ready')events.ready()
      events.count()
      if(msg.hits?.length)events.damage(msg)
    }
    socket.onclose=async e=>{
      if(ws!==socket)return
      disconnect()
      if(!alive)return
      if(e.code===4002){
        alive=false;events.replaced();return
      }
      events.wait()
      try{await events.check()}catch(error){
        if(error.status===401&&alive&&!ws){alive=false;events.expired();return}
      }
      if(!alive||ws)return
      if(++attempt>5){alive=false;events.offline();return}
      retry=setTimeout(connect,e.code===4001?100:Math.min(5500,attempt*1200))
    }
  }
  return {
    get me(){return me},now,players,input,
    get count(){return players.size-Number(players.has('dummy'))},
    open(){alive=true;attempt=0;connect()},
    close(){alive=false;disconnect()},
    projectiles(t){
      for(const [id,s] of shots)if(t>=s.end)shots.delete(id)
      return shots.values()
    },
    frames(t){return ahead?[pose(ahead,t),...others(t)]:[]}
  }
}
