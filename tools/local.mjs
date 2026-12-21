import {serveFleet} from "./live-local.mjs"
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import worker from '../dist/worker.js'
import {testEnv} from './mock.mjs'
const env=testEnv(),port=Number(process.env.PORT||4173)
const types={'.webp':'image/webp','.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain'}
const local=http.createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+port && req.headers.host!=='localhost:'+port) return res.writeHead(403).end()
  const u=new URL(req.url,'http://'+req.headers.host)
  try {
    if(u.pathname.startsWith('/api/')){
      const data=[]
      for await(const piece of req)data.push(piece)
      const request=new Request(u,{method:req.method,headers:req.headers,body:data.length?Buffer.concat(data):undefined})
      const reply=await (u.pathname==='/api/login'?env.login(request):worker.fetch(request,env))
      res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()))
    } else {
      const path=u.pathname==='/'?'/index.html':u.pathname
      if(!/^\/[\w.-]+$/.test(path))throw Error()
      const raw=await readFile('dist/site'+path)
      res.writeHead(200,{'Content-type':types[extname(path)]||'text/plain'});res.end(raw)
    }
  } catch {res.writeHead(404).end()}
}).listen(port,'127.0.0.1',()=>console.log('Local test accounts only: http://127.0.0.1:'+port))
serveFleet(local,env,port)
