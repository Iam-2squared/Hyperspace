import {turn,add,sub} from './universe.js'
// Presence is opt-in for this login only. Do not write telemetry to D1.
export function radio(getState,report){
  const peers=new Map()
  let socket,retry,ticker,wanted=false,status='ソロ',lastSent='',heartbeat=0
  const render=()=>report(wanted,status==='接続中'?'通信中 · '+(peers.size+1)+'隻':status)
  function stop(){
    clearTimeout(retry);clearInterval(ticker)
    if(socket){socket.onclose=null;socket.close();socket=null}
    peers.clear();lastSent=''
  }
  function send(force=false){
    const s=getState()
    if(!s||socket?.readyState!==1)return
    if(performance.now()-heartbeat>22000){socket.send('ping');heartbeat=performance.now()}
    if(!force&&!peers.size)return
    const frame=JSON.stringify({p:s.p.map(n=>+n.toFixed(4)),pitch:s.pitch,yaw:s.yaw,color:s.color})
    if(frame!==lastSent||force){socket.send(frame);lastSent=frame}
  }
  function connect(){
    stop()
    if(!wanted||!getState()||document.hidden){status='ソロ';render();return}
    status='接続待ち';render()
    const url=new URL('/api/fleet',location.href)
    url.protocol=location.protocol==='https:'?'wss:':'ws:'
    const ws=socket=new WebSocket(url)
    ws.onmessage=({data})=>{
      if(socket!==ws||data==='pong')return
      const msg=JSON.parse(data)
      if(msg.op==='ready'){
        status='接続中';send(true);render()
        ticker=setInterval(send,250)
        retry=setTimeout(connect,540000)
      }
      if(msg.op==='exit'){peers.delete(msg.id);render()}
      if(msg.op==='enter'){
        peers.set(msg.id,{name:msg.name})
        lastSent='';render()
      }
      const peer=peers.get(msg.id)
      if(peer&&msg.pose){
        if(!peer.p)Object.assign(peer,msg.pose)
        peer.to=msg.pose;peer.color=msg.pose.color
      }
    }
    ws.onclose=e=>{
      if(ws!==socket)return
      stop()
      if([4001,4002,4003].includes(e.code))wanted=false
      status=wanted?'再接続中':'ソロ';render()
      if(wanted)retry=setTimeout(connect,8000)
    }
  }
  document.addEventListener('visibilitychange',connect)
  return {peers,get active(){return wanted},enable(value){wanted=value;connect()},step(dt){
    const k=1-Math.exp(-dt*11)
    for(const peer of peers.values()){
      if(!peer.to)continue
      peer.p=add(peer.p,sub(peer.to.p,peer.p),k)
      peer.yaw=turn(peer.yaw,peer.to.yaw,k);peer.pitch=turn(peer.pitch,peer.to.pitch,k)
    }
  }}
}
