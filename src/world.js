import {pose,steer,begin} from './battle.js'

// Only inputs go up the wire. Reapply unacknowledged commands for immediate
// controls while reconciling health, positions and timers with the room.
export function world(events){
  const players=new Map()
  let ws,alive=false,me='',sequence=0,pending=[],ahead=null,skew=0,lastPing=0
  let renew,watchdog,heartbeat,retry,attempt=0
  const now=()=>Date.now()+skew
  const others=t=>Array.from(players.values()).filter(p=>p.id!==me).map(p=>pose(p,t))
  function predict(p,m,t){
    const next=pose(p,t)
    if(m.a==='move')steer(next,m.x,m.y,t)
    else if(m.a!=='practice')begin(next,m.a,others(t),t)
    return next
  }
  function input(a,x=0,y=0){
    if(!me||!ahead||ws?.readyState!==1)return
    const m={a,n:++sequence,x,y},t=now()
    pending.push({m,t})
    ahead=predict(ahead,m,t)
    ws.send(JSON.stringify(m))
  }
  function disconnect(){
    clearTimeout(watchdog);clearTimeout(renew);clearTimeout(retry);clearInterval(heartbeat)
    const old=ws;ws=null
    if(old){old.onclose=old.onmessage=null;old.close(1000)}
    players.clear();me='';sequence=0;pending=[];ahead=null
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
        events.count()
        return
      }
      if(msg.op==='ready'){
        clearTimeout(watchdog)
        me=msg.id;skew=msg.t-Date.now();attempt=0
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
      if(msg.by===me)pending=pending.filter(item=>item.m.n>msg.ack)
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
    frames(t){return ahead?[pose(ahead,t),...others(t)]:[]}
  }
}
