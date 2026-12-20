import {colors,validPose} from '../src/universe.js'

// WebSockets are only for opt-in presence. The durable object's attachments
// survive hibernation, and never include the KGS token or a raw member ID.
export class Fleet {
  constructor(ctx){
    this.ctx=ctx
    if(ctx.setWebSocketAutoResponse)ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))
  }
  fetch(req){
    const pair=new WebSocketPair()
    this.join(pair[1],JSON.parse(decodeURIComponent(req.headers.get('X-Crew'))))
    return new Response(null,{status:101,webSocket:pair[0]})
  }
  send(ws,data){
    try{ws.send(JSON.stringify(data))}catch{}
  }
  peers(except){
    const others=[]
    for(const ws of this.ctx.getWebSockets()){
      if(ws===except||ws.readyState!==1)continue
      const meta=ws.deserializeAttachment()
      if(!meta||meta.until<=Date.now()){ws.close(4001,'Session ended');continue}
      others.push([ws,meta])
    }
    return others
  }
  join(ws,who){
    const peers=this.peers(ws)
    this.ctx.acceptWebSocket(ws)
    if(peers.length>=96){ws.close(4003,'Full');return}
    const self={...who,id:crypto.randomUUID(),last:0,pose:null}
    ws.serializeAttachment(self)
    for(const [peer,meta] of peers){
      if(meta.tag===who.tag){peer.close(4002,'New connection');continue}
      this.send(peer,{op:'enter',id:self.id,name:self.name})
      this.send(ws,{op:'enter',id:meta.id,name:meta.name,pose:meta.pose})
    }
    this.send(ws,{op:'ready',until:self.until})
  }
  webSocketMessage(ws,raw){
    const m=ws.deserializeAttachment(),now=Date.now()
    if(!m||now>=m.until){ws.close(4001,'Session ended');return}
    if(typeof raw!=='string'||raw.length>360){ws.close(1008,'Invalid');return}
    if(raw==='ping'){ws.send('pong');return}
    if(now-m.last<150)return
    let frame
    try{frame=JSON.parse(raw)}catch{return}
    if(!frame||!validPose(frame)||!Number.isInteger(frame.color)||!colors[frame.color])return
    const {p,yaw,pitch,color}=frame
    m.pose={p,yaw,pitch,color}
    m.last=now
    ws.serializeAttachment(m)
    for(const [peer] of this.peers(ws))this.send(peer,{op:'move',id:m.id,pose:m.pose})
  }
  webSocketClose(ws){
    const m=ws.deserializeAttachment()
    if(m)for(const [peer] of this.peers(ws))this.send(peer,{op:'exit',id:m.id})
  }
  webSocketError(ws){try{ws.close(1011,'Connection error')}catch{}}
}
