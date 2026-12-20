import {createView} from './expedition.js'
import {colors,worlds,body,len,sub,dist,clamp,look,turn,locate,inRange,pilot,surface} from './universe.js'
import {instruments} from './cockpit.js'
import {audioBus} from './audio.js'
import {chart,km,journal} from './chart.js'
import {radio} from './radio.js'

const $=id=>document.getElementById(id)
const audio=audioBus(),dialog=$('modal'),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const keys=new Set(),drawInstruments=instruments($('cockpit'),$('scope'),$('stick'))
const view=createView($('space'))
const now=()=>Date.now()+clockDelta
let s=null,revision=0,clockDelta=0,toastTimer,locked=false,playingSound=false,sequence=Promise.resolve()
let busy=false,dirty=false,saving=false,lastSave=0,nextSave=0,selection,dye,scan=0,aim=false
let steering=null,x=0,y=0,drag=null,last=0,lastUi=0,lastMap=0,qualityFrames=0
const fail=msg=>{$('error').textContent=msg}
function toast(message,length=2800){
  clearTimeout(toastTimer)
  $('toast').textContent=message;$('toast').hidden=false
  toastTimer=setTimeout(()=>$('toast').hidden=true,length)
}
const fleet=radio(()=>s,(on,status)=>{
  $('networkState').textContent=status
  $('online').setAttribute('aria-checked',on)
  $('network').classList.toggle('active',on)
})
const map=chart(()=>s,id=>{selection=id;audio.tap()},now,fleet.peers,faceShip)
function deviceId(){
  let value
  try{value=localStorage.getItem('hyperspace.device')}catch{}
  if(!/^[A-Za-z0-9_-]{43}$/.test(value)){
    value=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').slice(0,43)
    try{localStorage.setItem('hyperspace.device',value)}catch{}
  }
  return value
}
async function api(action,body={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),13000)
  try{
    const result=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
      keepalive:action==="explore",credentials:'same-origin',cache:'no-store',body:JSON.stringify(body),signal:controller.signal})
    const data=await result.json()
    if(!result.ok)throw Object.assign(new Error(data.error),{status:result.status,expired:data.expired,data})
    return data
  }catch(e){
    if(e.status)throw e
    throw new Error('通信できません。接続を確認してください。')
  }finally{clearTimeout(timer)}
}
function cameraMode(on){
  if(s)s.pilot=on
  $('instruments').hidden=!on
  document.body.dataset.camera=on?'pilot':'chase'
  $('camera').setAttribute('aria-label',on?'三人称に切り替え':'一人称に切り替え')
  try{localStorage.setItem('hyperspace.view',on?'pilot':'chase')}catch{}
}
function clearInput(){
  keys.clear();x=y=0;steering=drag=null
  $('thumb').style.transform=''
  for(const b of $('engine').children)b.classList.remove('active')
}
function endScan(){scan=0;$('sweep').hidden=true}
function signedOut(msg=''){
  fleet.enable(false);clearInput();endScan()
  aim=busy=dirty=false;s=null;audio.engine(0)
  if(dialog.open)dialog.close()
  $('hud').hidden=true;$('pilot').textContent=$('shipName').value=''
  $('observations').replaceChildren();$('contacts').replaceChildren();$('fleetList').replaceChildren()
  $('save').textContent=''
  document.body.dataset.view='login'
  $('pin').value='';reveal(false);fail(msg)
}
function sync(packet){
  clockDelta=packet.now-Date.now();revision=packet.revision
}
function restore(packet){
  sync(packet)
  Object.assign(s,packet.state,{speed:0,bank:0,elevation:0})
  dirty=aim=false;endScan();clearInput()
  $('save').textContent=''
}
async function enter(user){
  const packet=await api('explore',{op:'open'})
  s={pilot:false}
  restore(packet)
  const name=user.name
  $('pilot').textContent=name
  try{s.pilot=localStorage.getItem('hyperspace.view')==='pilot'}catch{}
  cameraMode(s.pilot)
  fail('');$('hud').hidden=false;document.body.dataset.view='flight'
  if(s.route)toast(body(s.target).name+' へ航行中')
  else if(!Object.keys(s.book).length)toast('近くの星をスキャンして、星図から次の目的地へ',4900)
  else toast(s.ship+'  ·  航行データを復元しました')
  updateHud()
}
function reveal(show){
  $('pin').type=show?'text':'password'
  $('reveal').classList.toggle('on',show)
  $('reveal').setAttribute('aria-label',show?'PINを隠す':'PINを表示')
}
$('reveal').onclick=()=>reveal($('pin').type==='password')
$('login').onsubmit=async e=>{
  e.preventDefault()
  if(s||locked)return
  locked=$('submit').disabled=true;fail('')
  try{
    const payload={cohortCode:$('cohort').value,attendanceNumber:Number($('number').value),accountPin:$('pin').value,attemptId:deviceId()}
    $('pin').value='';reveal(false)
    await enter(await api('login',payload));audio.launch()
  }catch(e){fail(e.message)}
  finally{locked=$('submit').disabled=false}
}
function sound(enabled){
  try{
    audio.enable(enabled);playingSound=enabled
    $('sound').querySelector('use').setAttribute('href',enabled?'#speaker':'#muted')
    $('sound').setAttribute('aria-label',enabled?'音をオフ':'音をオン')
    $('speak').setAttribute('aria-checked',enabled)
    audio.tap()
  }catch{fail('この端末では音を再生できません。')}
}
$('sound').onclick=$('speak').onclick=()=>sound(!playingSound)
$('full').hidden=$('expandView').hidden=!document.fullscreenEnabled
$('full').onclick=$('expandView').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{toast('この端末では全画面表示が使えません。')}
}
document.addEventListener('fullscreenchange',()=>{
  const label=document.fullscreenElement?'全画面を解除':'全画面表示'
  $('full').setAttribute('aria-label',label)
  $('expandView').lastChild.textContent=label
})

// Serialize mutations, including manual flight saves racing a course change.
// Applying an old helm acknowledgement must never rewind the running simulator.
function command(cmd){
  const owner=s
  const write=async()=>{
    if(!owner||s!==owner)throw Error('ログインしてください。')
    try{
      const packet=await api('explore',{...cmd,revision})
      if(s!==owner)return
      sync(packet)
      if(cmd.op==='outfit')Object.assign(s,{ship:packet.state.ship,color:packet.state.color})
      if(cmd.op==='scan')s.book=packet.state.book
      if(cmd.op==='course')restore(packet)
      $('save').textContent=''
    }catch(e){
      if(owner===s){
        if(e.status===401)signedOut(e.message)
        else if(e.status===409&&e.data?.state){
          restore(e.data);if(dialog.open)dialog.close();toast(e.message)
        }
      }
      throw e
    }
  }
  const task=sequence.then(write,write)
  sequence=task.catch(()=>{})
  return task
}
async function flush(){
  if(!s||!dirty||s.route)return sequence
  dirty=false;saving=true;lastSave=performance.now()
  const owner=s
  try{
    await command({op:'helm',p:[...s.p],yaw:s.yaw,pitch:s.pitch,target:s.target})
  }catch(e){
    if(s===owner&&e.status!==409){
      dirty=true;nextSave=performance.now()+6000
      $('save').textContent='位置を再保存します'
    }
    throw e
  }finally{saving=false}
}
const saveSoon=()=>flush().catch(()=>{})
async function operation(task){
  if(busy||!s)return
  busy=true;clearInput();$('note').textContent=''
  for(const id of ['go','aim','apply','logout','action'])$(id).disabled=true
  try{
    await flush()
    if(s)await task()
  }catch(e){
    if(dialog.open)$('note').textContent=e.message
    else if(s)toast(e.message)
  }finally{
    busy=false
    for(const id of ['go','aim','apply','logout','action'])$(id).disabled=false
  }
}
$('logout').onclick=()=>operation(async()=>{await api('logout');signedOut()})
function menu(pane,id){
  if(!s||busy)return
  clearInput();endScan();s.speed=0;audio.tap();saveSoon()
  const count=Object.keys(s.book).length
  const [label,title]={
    map:['Solis  /  01','ソリス星系'],book:['Survey log  /  '+count+' of '+worlds.length,'航海日誌'],
    settings:['AV–07   /   '+s.ship,'機体・設定'],guide:['Flight controls','操縦ガイド']
  }[pane]
  $('eyebrow').textContent=label;$('title').textContent=title;$('note').textContent=''
  dialog.dataset.pane=pane
  for(const p of ['map','book','settings','guide'])$(p+'Pane').hidden=pane!==p
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  if(pane==='map'){selection=id||s.target;map.pick(selection)}
  if(pane==='book')journal(s,id,target=>menu('map',target))
  if(pane==='settings'){$('shipName').value=s.ship;paint(s.color)}
}
function dismiss(){if(!busy){dialog.close();audio.tap();clearInput()}}
$('dismiss').onclick=$('back').onclick=dismiss
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()})
dialog.addEventListener('click',e=>{
  const r=dialog.getBoundingClientRect()
  if(e.target===dialog&&(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom))dismiss()
})
$('atlas').onclick=$('destination').onclick=()=>menu('map')
$('settings').onclick=$('network').onclick=()=>menu('settings')
$('guide').onclick=()=>menu('guide')
$('book').onclick=()=>menu('book')
$('camera').onclick=()=>{cameraMode(!s.pilot);audio.tap()}
$('online').onclick=()=>{
  fleet.enable(!fleet.active);audio.tap()
  $('note').textContent=fleet.active?'同じ星系の探査船と位置を共有します。':'共有を終了しました。'
}
$('nextMap').onclick=()=>menu('map',nextWorld().id)
function nextWorld(){
  return worlds.filter(w=>!s.book[w.id]).sort((a,b)=>dist(s.p,a.p)-dist(s.p,b.p))[0]||body(s.target)
}
function paint(i){
  dye=i
  for(const [j,button] of [...$('colors').children].entries()){
    button.setAttribute('aria-pressed',i===j)
    button.firstElementChild.style.visibility=i===j?'visible':'hidden'
  }
}
colors.forEach((hex,i)=>{
  const b=document.createElement('button');b.type='button'
  b.setAttribute('aria-label',['オレンジ','シアン','ゴールド','ミント','バイオレット','ホワイト'][i])
  b.style.backgroundColor=hex
  b.innerHTML='<svg><use href="#tick"/></svg>'
  b.onclick=()=>paint(i);$('colors').append(b)
})
$('paint').onsubmit=e=>{
  e.preventDefault()
  operation(async()=>{
    await command({op:'outfit',ship:$('shipName').value.trim(),color:dye})
    audio.tap();dialog.close();toast(s.ship+'  ·  機体を更新しました')
  })
}
function takeOver(){
  aim=false
  if(s.route){
    s.route=null;s.speed=0;dirty=true
    toast('手動操縦に切り替えました',1500);saveSoon()
  }
  endScan()
}
function orient(id){
  takeOver();s.speed=0;s.target=id;dirty=aim=true
  if(dialog.open)dialog.close()
  audio.tap()
}
function faceShip(id){
  const peer=fleet.peers.get(id)
  if(busy||!peer?.p)return
  takeOver();s.speed=0;aim=id;dialog.close();audio.tap()
  toast(peer.name+' の方向へ旋回します',1800)
}
$('aim').onclick=()=>orient(selection)
$('focus').onclick=()=>orient(s.target)
function course(id){
  operation(async()=>{
    await command({op:'course',id})
    dialog.close();audio.warp();toast(body(id).name+' へ出航  ·  閉じても航行は続きます')
  })
}
function startScan(id){
  if(!s||scan||busy||s.route||!inRange(s.p,body(id)))return
  if(dialog.open)dialog.close()
  if(s.target!==id)dirty=true
  s.target=id;aim=false;s.speed=0;scan=now();audio.tap()
  $('sweep').hidden=false;$('toast').hidden=true;clearInput()
}
async function completeScan(){
  const id=s.target,owner=s
  endScan()
  await operation(async()=>{
    await command({op:'scan',id});audio.launch()
  })
  if(s===owner&&s.book[id])menu('book',id)
}
$('go').onclick=()=>{
  const act=$('go').dataset.act
  if(act==='resume')dismiss()
  if(act==='log')menu('book',selection)
  if(act==='course')course(selection)
  if(act==='scan')startScan(selection)
}
$('action').onclick=()=>{
  if(!s||busy)return
  if(scan)endScan()
  else if(s.route)takeOver()
  else if(!inRange(s.p,body(s.target)))course(s.target)
  else if(s.book[s.target])menu('map',nextWorld().id)
  else startScan(s.target)
}

const flying=()=>s&&!busy&&!dialog.open
function stick(e){
  const r=$('stick').getBoundingClientRect()
  let dx=(e.clientX-r.x-r.width/2)/(r.width*.36),dy=(e.clientY-r.y-r.height/2)/(r.height*.36)
  const radius=Math.max(1,Math.hypot(dx,dy));x=dx/radius;y=-dy/radius
  $('thumb').style.transform='translate(-50%,-50%) translate('+x*r.width*.31+'px,'+-y*r.height*.31+'px)'
}
$('stick').onpointerdown=e=>{
  if(!flying()||steering!==null)return
  takeOver();steering=e.pointerId;$('stick').setPointerCapture(steering);stick(e)
}
$('stick').onpointermove=e=>{if(steering===e.pointerId)stick(e)}
$('stick').onlostpointercapture=e=>{if(steering===e.pointerId){steering=null;x=y=0;$('thumb').style.transform=''}}
$('space').onpointerdown=e=>{
  if(!flying()||drag)return
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false}
  $('space').setPointerCapture(e.pointerId)
}
$('space').onpointermove=e=>{
  if(!flying()||drag?.id!==e.pointerId)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!drag.moved&&Math.hypot(dx,dy)<4)return
  takeOver();drag.moved=true
  const k=2.5/Math.min(innerWidth,innerHeight)
  s.yaw=turn(0,s.yaw+dx*k,1);s.pitch=clamp(s.pitch-dy*k,-1.55,1.55)
  s.bank=clamp(dx/12,-1,1)
  drag.x=e.clientX;drag.y=e.clientY;dirty=true
}
$('space').onpointerup=e=>{
  if(!flying()||drag?.id!==e.pointerId||drag.moved)return
  let best=Infinity,selected
  for(const w of worlds){
    const {x,y,z}=view.project(w.p)
    if(z<.02)continue
    const r=Math.max(17,innerHeight*(innerWidth/innerHeight<.94?.67:.94)*w.r/z)
    if(Math.hypot(x-e.clientX,y-e.clientY)<r&&z<best){selected=w.id;best=z}
  }
  if(selected)menu('map',selected)
}
$('space').onlostpointercapture=()=>{drag=null}
for(const [id,key] of [['warp','boost'],['thrust','up'],['reverse','back']]){
  const b=$(id)
  b.onpointerdown=e=>{
    if(!flying())return
    takeOver();b.setPointerCapture(e.pointerId);b.classList.add('active');keys.add(key)
  }
  b.onlostpointercapture=()=>{keys.delete(key);b.classList.remove('active')}
  b.oncontextmenu=e=>e.preventDefault()
}
const flyKeys=['w','s','a','d','arrowleft','arrowright','arrowup','arrowdown','shift']
document.addEventListener('keydown',e=>{
  if(!flying()||e.ctrlKey||e.metaKey||e.altKey)return
  const key=e.key.toLowerCase()
  if(![...flyKeys,'m','j','c','escape',' ','f'].includes(key))return
  e.preventDefault();if(e.repeat)return
  if(flyKeys.includes(key)){takeOver();keys.add(key);return}
  if(key==='m')menu('map')
  if(key==='j')menu('book')
  if(key==='c')$('camera').click()
  if(key==='escape')menu('settings')
  if(key===' ')$('action').click()
  if(key==='f')orient(s.target)
})
document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()))
function freeze(){
  clearInput();audio.engine(0)
  if(s&&!s.route){s.speed=0;saveSoon()}
}
window.addEventListener('blur',freeze)
window.addEventListener('pagehide',freeze)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)freeze()
  else{last=0;lastUi=0}
})
const pressed=(...args)=>Number(args.some(key=>keys.has(key)))
let hit=0
function step(dt,t){
  const clock=now()
  if(s.route){
    const position=locate(s.route,clock)
    const bank=clamp(turn(s.yaw,position.yaw,1)-s.yaw,-.24,.24)
    Object.assign(s,position)
    s.bank+=(bank*2-s.bank)*dt*5
    if(position.done){
      s.route=null;s.speed=0;audio.tap();toast(body(s.target).name+' に到着しました。')
    }
  }else if(scan){
    if(clock-scan>=2200)completeScan()
  }else if(!busy&&!dialog.open){
    const h=clamp(x+pressed('arrowright','d')-pressed('arrowleft','a'),-1,1)
    const v=clamp(y+pressed('arrowup')-pressed('arrowdown'),-1,1)
    const thrust=pressed('shift','boost')?2:pressed('w','up')-pressed('s','back')
    s.bank+=(h-s.bank)*(1-Math.exp(-dt*7))
    s.elevation+=(v-s.elevation)*(1-Math.exp(-dt*7))
    if(aim){
      const goal=aim===true?body(s.target).p:fleet.peers.get(aim)?.p
      if(!goal||dist(goal,s.p)<.001){aim=false;return}
      const [a,b]=look(sub(goal,s.p)),k=1-Math.exp(-dt*7)
      s.yaw=turn(0,turn(s.yaw,a,k),1);s.pitch=clamp(turn(s.pitch,b,k),-1.55,1.55)
      if(Math.abs(turn(s.yaw,a,1)-s.yaw)<.005&&Math.abs(s.pitch-b)<.023)aim=false
      dirty=true
    }else if(thrust||s.speed||h||v){
      if(!pilot(s,dt,h,v,thrust)&&t-hit>2200){
        toast(len(s.p)>4300?'星系の端です。星図から帰還できます。':'安全距離を保つため停止しました',1400);hit=t
      }
      dirty=true
    }
    if(dirty&&!saving&&t>nextSave&&t-lastSave>((thrust||h||v||drag||s.speed||aim)?14000:1800))saveSoon()
  }
  fleet.step(dt)
}
function actionText(name,icon){
  if($('action').lastElementChild.textContent===name)return
  $('action').lastElementChild.textContent=name
  $('action').querySelector('use').setAttribute('href','#'+icon)
}
function updateHud(){
  const w=body(s.target),near=inRange(s.p,w),clock=now()
  $('class').textContent=w.type+' · '+(s.book[w.id]?'観測済':'未観測')
  $('world').textContent=w.name
  $('distance').textContent=km(surface(s.p,w))
  $('speed').textContent=Math.round(s.speed*100).toLocaleString('en-US')
  let fraction=Math.abs(s.speed)/104,label
  if(scan){
    fraction=(clock-scan)/2200;label='スキャン中'
    actionText('中止','close')
  }else if(s.route){
    label='自動航行 · '+Math.max(0,Math.ceil((s.route.end-clock)/1000))+'秒'
    fraction=s.progress||0;actionText('航行を解除','close')
  }else if(near){
    label=s.speed?'手動操縦':'観測圏内'
    if(s.book[w.id])actionText('次の星へ','orbit')
    else actionText('スキャン','scan')
  }else{
    label=Math.abs(s.speed)>36?'ブースト':s.speed?'手動操縦':'停船中'
    actionText('自動航行','ship')
  }
  $('mode').textContent=label
  $('track').firstElementChild.style.width=clamp(fraction*100,0,100)+'%'
}
const tags=new Map()
function markers(){
  const taken=[],seen=new Set(),width=innerWidth,height=innerHeight
  const hudBottom=Math.max(90,Math.min(185,height*.235))
  function label(id,text,x,y,world){
    if(x<44||x>width-44||y<Math.min(125,height*.23)||y>height-hudBottom||taken.some(p=>Math.abs(p.x-x)<95&&Math.abs(p.y-y)<31))return
    taken.push({x,y});seen.add(id)
    let tag=tags.get(id)
    if(!tag||!tag.isConnected){
      tag=document.createElement(world?'button':'span')
      tag.className=world?'tag':'tag peer'
      if(world){
        tag.append(document.createElement('i'))
        tag.onclick=()=>menu('map',id)
      }
      tag.append(document.createTextNode(text));$('contacts').append(tag);tags.set(id,tag)
    }
    tag.style.left=Math.round(x)+'px';tag.style.top=Math.round(y)+'px'
  }
  for(const [id,peer] of fleet.peers){
    if(!peer.p)continue
    const {x,y,z}=view.project(peer.p)
    if(z>0)label(id,peer.name,x,y-24,false)
  }
  for(const w of worlds){
    const {x,y,z}=view.project(w.p)
    if(w.id===s.target){
      const dx=x-width/2,dy=y-height/2,d=Math.hypot(dx,dy)||1
      $('focus').hidden=aim||!!s.route||d<55
      if(!$('focus').hidden){
        const k=Math.min(1,(width*.5-31)/Math.abs(dx),height*.237/Math.abs(dy))
        $('focus').style.cssText='left:'+(width*.5+k*dx)+'px;top:'+(height*.5+k*dy)+'px;transform:translate(-50%,-50%) rotate('+Math.atan2(dx,-dy)+'rad)'
      }
      continue
    }
    if(z<=0||Math.hypot(x-width*.5,y-height*.5)<65)continue
    const size=height*(width/height<.94?.67:.94)*w.r/z
    label(w.id,w.name,x,y+Math.min(82,size)+19,true)
  }
  for(const [id,tag] of tags)if(!seen.has(id)){tag.remove();tags.delete(id)}
}
function frame(t){
  requestAnimationFrame(frame)
  if(document.hidden)return
  const interval=t-last
  if(last&&interval<(dialog.open?78:s?14:reduced?250:32))return
  const dt=last?Math.min(interval*.001,.14):0
  last=t
  if(s){
    if(interval>63&&!dialog.open){if(++qualityFrames>24){view.soften();qualityFrames=0}}
    else qualityFrames=Math.max(0,qualityFrames-1)
    step(dt,t)
    if(!s)return
  }
  const seconds=(now()%86400000)*.001
  view.frame(s,reduced&&!s?22:seconds,fleet.peers)
  if(s){
    if(!dialog.open){
      markers()
      if(s.pilot)drawInstruments(s,fleet.peers)
    }else if(dialog.dataset.pane==='map'&&t-lastMap>150){map.draw();lastMap=t}
  }
  if(t-lastUi>85){
    if(s){updateHud();audio.engine(dialog.open?0:.09+Math.abs(s.speed)/120)}
    else $('clock').textContent=new Date().toISOString().slice(11,19)+' UTC'
    lastUi=t
  }
}
requestAnimationFrame(frame)
api('session').then(enter).catch(e=>{if(e.status!==401)fail(e.message)}).finally(()=>{$('submit').disabled=false})
