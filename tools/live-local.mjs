// Loopback-only adapter. Use Playwright's bundled WebSocket server so local
// two-browser tests exercise the same auth, room and wire format as production.
import {createRequire} from 'node:module'
import {dirname,join} from 'node:path'
import worker,{Fleet} from '../dist/worker.js'
const require=createRequire(import.meta.url)
const {wsServer:WebSocketServer}=require(join(dirname(require.resolve('playwright-core/package.json')),'lib/utilsBundle.js'))
export function serveFleet(server,env,port){
  const sockets=new WebSocketServer({noServer:true,maxPayload:1024})
  const room=new Fleet({getWebSockets:()=>sockets.clients,acceptWebSocket(){}})
  server.on('upgrade',async(req,socket,head)=>{
    try{
      if(!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host))throw Error()
      let player
      const FLEET={getByName:()=>({fetch(r){
        player=JSON.parse(decodeURIComponent(r.headers.get('X-Crew')))
        return new Response('ok')
      }})}
      const url=new URL(req.url,'http://'+req.headers.host)
      const response=await worker.fetch(new Request(url,{headers:req.headers}),{...env,FLEET})
      if(!response.ok||!player)throw Error()
      sockets.handleUpgrade(req,socket,head,ws=>{
        ws.serializeAttachment=m=>{ws.meta=m}
        ws.deserializeAttachment=()=>ws.meta
        ws.on('message',m=>room.webSocketMessage(ws,m.toString()))
        ws.on('close',()=>room.webSocketClose(ws))
        ws.on('error',()=>room.webSocketError(ws))
        room.join(ws,player)
      })
    }catch{socket.destroy()}
  })
}
