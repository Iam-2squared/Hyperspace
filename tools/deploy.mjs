import {readFile,readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {extname} from 'node:path'
import {pathToFileURL} from 'node:url'

const headers = `/*
  Cache-Control: no-cache
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Frame-Options: DENY
  Permissions-Policy: camera=(),microphone=(),geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' wss://hyperspace.yosuke-gw.workers.dev; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'
`
export async function bundle(db){
  const manifest={},files={}
  const mime={'.webp':'image/webp','.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'}
  for(const key of await readdir('dist/site')){
    const content=await readFile('dist/site/'+key)
    const type=mime[extname(key)]
    if(!type)throw Error('Unexpected asset '+key)
    const hash=createHash('sha256').update(type).update(content).digest('hex').slice(0,32)
    manifest['/'+key]={hash,size:content.length}
    files[hash]={type,base64:content.toString('base64')}
  }
  const metadata={
    main_module:'worker.js',compatibility_date:'2026-12-16',
    bindings:[{type:'service',name:'KGS_AUTH',service:'kgs01'},{type:'d1',name:'DB',id:db},
      {type:'durable_object_namespace',name:'FLEET',class_name:'Fleet'}],
    keep_bindings:['secret_text'],
    assets:{config:{html_handling:'auto-trailing-slash',_headers:headers,run_worker_first:['/api/*']}},
    observability:{enabled:true,head_sampling_rate:.02,redact_query_string:true,traces:{enabled:true,head_sampling_rate:.01}}
  }
  return {manifest,files,metadata,worker:await readFile('dist/worker.js','utf8')}
}
export async function publish(request,account,data){
  const base='/accounts/'+account+'/workers',path=base+'/scripts/hyperspace'
  const current=await request({method:'GET',path:path+'/settings'})
  if(!current.result.bindings.some(b=>b.name==='FLEET'&&b.type==='durable_object_namespace')){
    data.metadata.migrations={new_tag:'fleet-v1',new_sqlite_classes:['Fleet']}
  }
  const session=await request({method:'POST',path:path+'/assets-upload-session',body:{manifest:data.manifest}})
  const {buckets,jwt}=session.result
  let token=buckets.length?null:jwt
  for(const hashes of buckets) {
    const form=new FormData()
    for(const hash of hashes){
      const f=data.files[hash]
      form.append(hash,new Blob([f.base64],{type:f.type}),hash)
    }
    const upload=await request({method:'POST',path:base+'/assets/upload',query:{base64:true},body:form,headers:{Authorization:'Bearer '+jwt}})
    if(upload.result?.jwt)token=upload.result.jwt
  }
  if(!token)throw Error('Incomplete asset upload')
  data.metadata.assets.jwt=token
  const form=new FormData()
  form.append('metadata',new Blob([JSON.stringify(data.metadata)],{type:'application/json'}))
  form.append('worker.js',new Blob([data.worker],{type:'application/javascript+module'}),'worker.js')
  const {result}=await request({method:'PUT',path,body:form})
  return {id:result.id,etag:result.etag}
}
async function main(){
  const {CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:key,HYPERSPACE_DB_ID:db}=process.env
  if(!account||!key||!db)throw Error('Set Cloudflare account, token and D1 database ID.')
  const request=async ({path,method,body,headers,query})=>{
    const url=new URL('https://api.cloudflare.com/client/v4'+path)
    for(const [name,value] of Object.entries(query||{}))url.searchParams.set(name,value)
    const multipart=body instanceof FormData
    const response=await fetch(url,{method,headers:{Authorization:'Bearer '+key,...(!multipart?{'Content-Type':'application/json'}:{}),...headers},
      body:multipart?body:JSON.stringify(body)})
    const res=await response.json()
    if(!response.ok||!res.success)throw Error('Cloudflare '+response.status+' '+JSON.stringify(res.errors))
    return res
  }
  console.log(await publish(request,account,await bundle(db)))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) await main()
