import { HZ, clamp, command, createFlight, distance, duration, format, milestone, speedAt, step } from './flight.js'
import { createScene } from './scene.js'
import { systemIndex,systems } from './sky.js'
import { software } from './software.js'
import { instruments } from './cockpit.js'
import { audioBus } from './audio.js'

const $=id=>document.getElementById(id)
const audio=audioBus(), dialog=$('modal'), reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
const metric=km=>format(km).join(' ')
const keys=new Set()
let app,player,flight,run,phase='login',dialogType='',playingSound=false
let steering=null,x=0,y=0,bank=0,elapsed=0,last=performance.now(),impactTime=0
let slowFrames=0, lastRender=0, locked=false
const fail=msg=>{$('error').textContent=msg}
const drawInstruments=instruments($('cockpit'),$('scope'),$('stick'))
let pilot=true
function cameraMode(first,save=true){
  pilot=first
  document.body.dataset.camera=pilot?'pilot':'chase'
  $('firstPerson').setAttribute('aria-pressed',String(first))
  $('thirdPerson').setAttribute('aria-pressed',String(!first))
  $('instruments').hidden=!first
  const hint=(first?'三人称':'一人称')+'に切り替え'
  $('camera').title=hint+' (C)'
  $('camera').setAttribute('aria-label',hint)
  if(save){
    try{localStorage.setItem('hyperspace.view',first?'pilot':'chase')}catch{}
    audio.tap()
  }
}
try{pilot=localStorage.getItem('hyperspace.view')!=='chase'}catch{}
cameraMode(pilot,false)
$('firstPerson').onclick=()=>cameraMode(true)
$('thirdPerson').onclick=()=>cameraMode(false)
$('camera').onclick=()=>cameraMode(!pilot)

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
      credentials:'same-origin',cache:'no-store',body:JSON.stringify(body),signal:controller.signal})
    const data=await result.json()
    if(!result.ok)throw Object.assign(new Error(data.error),{status:result.status,expired:data.expired})
    return data
  }catch(e){
    if(e.status)throw e
    throw new Error('通信できません。接続を確認してください。')
  }finally{clearTimeout(timer)}
}
function view(name){
  phase=name
  const game=['flight','impact','paused','result'].includes(name)
  document.body.dataset.view=game?'flight':name
  $('top').hidden=$('home').hidden=$('model').hidden=game
  $('hud').hidden=!['flight','paused'].includes(name)
  $('login').hidden=name!=='login'
  $('profile').hidden=$('launch').hidden=name!=='launch'
  $('flash').style.opacity=0
  if(!game) {
    flight=run=null
    if(dialog.open)dialog.close()
    audio.engine(0)
  }
}
function home(user) {
  if(!user?.name)return
  player=user
  $('pilot').textContent=user.name
  $('best').textContent=user.best?metric(user.best):'—'
  fail('');view('launch')
}
function signedOut(msg=''){
  player=null;view('login');$('pin').value='';reveal(false);fail(msg)
}
function reveal(show){
  $('pin').type=show?'text':'password'
  $('reveal').classList.toggle('on',show)
  $('reveal').setAttribute('aria-label',show?'PINを隠す':'PINを表示')
}
$('reveal').onclick=()=>reveal($('pin').type==='password')
$('login').onsubmit=async e=>{
  e.preventDefault()
  if(phase!=='login'||locked)return
  locked=$('submit').disabled=true
  fail('')
  try{
    const payload={cohortCode:$('cohort').value,attendanceNumber:Number($('number').value),
      accountPin:$('pin').value,attemptId:deviceId()}
    $('pin').value='';reveal(false)
    const user=await api('login',payload)
    home(user);audio.tap()
  }catch(e){fail(e.message)}
  finally{locked=$('submit').disabled=false}
}
$('logout').onclick=async()=>{
  if(locked)return
  locked=true
  try{await api('logout');signedOut()}catch(e){fail(e.message)}finally{locked=false}
}
function sound(enabled){
  try{
    audio.enable(enabled)
    playingSound=enabled
    $('sound').firstElementChild.firstElementChild.setAttribute('href',enabled?'#speaker':'#muted')
    $('sound').setAttribute('aria-label',enabled?'音をオフ':'音をオン')
    audio.tap()
  }catch{fail('この端末では音を再生できません。')}
}
$('sound').onclick=()=>sound(!playingSound)
$('full').hidden=!document.fullscreenEnabled
$('full').onclick=async()=>{try{
  if(document.fullscreenElement)await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}catch{fail('全画面に切り替えられません。')}}
document.addEventListener('fullscreenchange',()=>$('full').setAttribute('aria-label',document.fullscreenElement?'全画面を解除':'全画面表示'))

function resetControls(){
  keys.clear();steering=null;x=y=0
  $('thumb').style.transform=''
}
function steer(e){
  if(!steering||steering.pointer!==e.pointerId)return
  const dx=e.clientX-steering.x,dy=e.clientY-steering.y
  const r=Math.max(steering.r,Math.hypot(dx,dy))
  x=dx/r;y=-dy/r
  $('thumb').style.transform='translate(calc(-50% + '+x*steering.r+'px),calc(-50% - '+y*steering.r+'px))'
}
const hud=$('hud')
hud.onpointerdown=e=>{
  if(steering || phase!=='flight'||e.target.closest('button')||e.button!==0)return
  const r=$('stick').getBoundingClientRect(),cx=r.x+r.width/2,cy=r.y+r.height/2
  const center=Math.hypot(e.clientX-cx,e.clientY-cy)<=r.width*.57
  steering={pointer:e.pointerId,x:center?cx:e.clientX,y:center?cy:e.clientY,r:r.width*.315}
  hud.setPointerCapture(e.pointerId);steer(e);e.preventDefault()
}
hud.onpointermove=steer
hud.onlostpointercapture=hud.onpointerup=hud.onpointercancel=e=>{
  if(e.pointerId===steering?.pointer)resetControls()
}
const controlCodes=['KeyA','KeyD','KeyW','KeyS','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
addEventListener('keydown',e=>{
  if(dialog.open||e.altKey||e.ctrlKey||e.metaKey)return
  if(e.code==='KeyC'&&!e.repeat&&['launch','flight'].includes(phase)){
    e.preventDefault();cameraMode(!pilot)
  }
  if(phase!=='flight')return
  if(controlCodes.includes(e.code)){e.preventDefault();keys.add(e.code)}
  if((e.code==='Escape'||e.code==='KeyP')&&!e.repeat){e.preventDefault();pause()}
})
addEventListener('keyup',e=>keys.delete(e.code))
function input(){
  const down=(a,b)=>+(keys.has(a)||keys.has(b))
  return command(x+down('ArrowRight','KeyD')-down('ArrowLeft','KeyA'),y+down('ArrowUp','KeyW')-down('ArrowDown','KeyS'))
}
function panel(type,tag,title,action){
  dialogType=type
  $('tag').lastElementChild.textContent=tag
  $('dialogTitle').textContent=title
  $('guide').hidden=type!=='help'
  $('score').hidden=type!=='result'
  $('ranking').hidden=!['result','ranks'].includes(type)
  $('dismiss').hidden=type==='result'
  $('exit').hidden=!['result','pause'].includes(type)
  $('accept').textContent=action
  $('accept').disabled=$('exit').disabled=false
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
}
function engineLevel(){
  const {sector,time}=flight
  return time>=duration(sector)?1.85:1+(speedAt(sector,time)-1)*.28
}
function dismiss(){
  if(dialogType==='result')return
  dialog.close()
  if(phase==='paused') {
    resetControls();view('flight');last=performance.now();audio.engine(engineLevel())
  }
}
$('dismiss').onclick=dismiss
dialog.oncancel=e=>{e.preventDefault();dismiss()}
$('accept').onclick=()=>dialogType==='result'?start():dismiss()
$('exit').onclick=()=>{if(!locked)home(player)}
$('helpBtn').onclick=()=>panel('help','FLIGHT MANUAL','遊び方','閉じる')
function pause(){
  if(phase!=='flight')return
  resetControls()
  view('paused')
  audio.engine(0)
  panel('pause','FLIGHT PAUSED','一時停止','再開')
}
$('pause').onclick=pause
addEventListener('blur',pause)
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})

function showBoard(data){
  $('rows').replaceChildren()
  const mine=data.board.find(r=>r.mine)
  if(mine)player.best=mine.best
  const list=data.board.slice(0,10)
  if(mine?.rank>10)list.push(mine)
  for(const item of list){
    const row=document.createElement('div')
    row.className='rankRow'+(item.mine?' mine':'')
    for(const [value,tag] of [[String(item.rank).padStart(2,'0'),'b'],[item.name,'span'],[metric(item.best),'b']]){
      const label=document.createElement(tag)
      label.textContent=value;row.append(label)
    }
    $('rows').append(row)
  }
  $('status').textContent=mine?'あなたの順位　'+mine.rank+'位':list.length?'':'まだ記録がありません。'
  $('refresh').hidden=true
  const row=$('rows').querySelector('.mine')
  if(row)$('rows').scrollTop=Math.max(0,row.offsetTop-$('rows').offsetTop-45)
}
function loading(msg){
  $('refresh').hidden=true
  $('status').textContent=msg
  $('rows').replaceChildren()
}
async function ranks(){
  panel('ranks','LEADERBOARD','ランキング','閉じる')
  loading('読み込み中…')
  try{
    const data=await api('ranking')
    if(dialog.open && dialogType==='ranks')showBoard(data)
  }catch(e){
    if(e.status===401)return signedOut(e.message)
    $('status').textContent=e.message
    $('refresh').hidden=false;$('refresh').textContent='もう一度読み込む'
  }
}
$('ranks').onclick=ranks

async function start(){
  if(!player||locked||!['launch','result'].includes(phase))return
  if(!app){fail('3D表示を準備できません。ブラウザのWebGLを有効にしてください。');return}
  locked=$('start').disabled=$('accept').disabled=$('exit').disabled=true
  fail('');audio.tap()
  try{
    const data=await api('start',{physics:2})
    if(dialog.open)dialog.close()
    player.name=data.name
    flight=createFlight(data.seed)
    run={id:data.flight,keys:[],queue:[],running:false,record:null,best:player.best}
    resetControls();bank=0
    view('flight');audio.launch();audio.engine(1)
    render(0)
    last=performance.now()
    if(document.hidden)pause()
  }catch(e){
    if(e.status===401)signedOut(e.message)
    else if(dialog.open)$('status').textContent=e.message
    else fail(e.message)
  }finally{locked=$('start').disabled=$('accept').disabled=$('exit').disabled=false}
}
$('start').onclick=start
function queueLeg(sector,pass){
  run.queue.push({action:pass?'split':'finish',data:{sector,flight:run.id,commands:btoa(String.fromCharCode(...run.keys))}})
  run.keys=[]
  flush(run)
}
async function flush(task) {
  if(task!==run||task.running)return
  task.running=true;task.error=null
  while(task.queue.length && task===run) {
    const q=task.queue[0]
    try{
      const data=await api(q.action,q.data)
      if(q.action==='finish')task.record=data
      task.queue.shift()
    }catch(e){
      if(e.status===401 && task===run){signedOut(e.message);return}
      task.error=e
      break
    }
  }
  task.running=false
  if(phase==='result' && task===run)resultBoard()
}
function resultBoard(){
  const ready=!!(run.record||run.error)
  $('accept').disabled=$('exit').disabled=!ready
  if(run.record) {
    showBoard(run.record)
    $('badge').textContent=player.best>run.best?'自己ベスト更新':''
  } else if(run.error) {
    $('status').textContent='未保存　'+run.error.message
    $('refresh').hidden=false;$('refresh').textContent='再送信'
  } else loading('飛行記録を照合中…')
}
$('refresh').onclick=()=>{
  if(dialogType==='ranks')ranks()
  else {flush(run);resultBoard()}
}
addEventListener('online',()=>{if(run?.error)flush(run)})
function gameOver(){
  view('result')
  panel('result','FLIGHT OVER','飛行距離','もう一度飛ぶ')
  $('result').textContent=metric(distance(flight))
  $('badge').textContent=''
  resultBoard()
}
function tick(){
  const sector=flight.sector,key=input()
  run.keys.push(key)
  step(flight,key)
  if(flight.time===duration(sector)){audio.warp();audio.engine(1.85)}
  else if(flight.time%6===0 && flight.time<duration(flight.sector))audio.engine(engineLevel())
  if(flight.sector!==sector)queueLeg(sector,true)
  if(flight.dead){
    resetControls()
    audio.engine(0);audio.impact()
    view('impact');impactTime=0
    queueLeg(sector,false)
  }
}
function label(el,text){if(el.textContent!==text)el.textContent=text}
function render(sub) {
  if(!app)return
  const hitting=phase==='impact'||phase==='result'
  const animation=app.frame(flight,reduced&&!flight?1:elapsed,sub,hitting?impactTime:-1,pilot,reduced)
  if(!flight||!animation)return
  if(hitting){
    $('flash').style.background='#ff7237'
    $('flash').style.opacity=reduced?0:Math.max(0,.32-1.8*impactTime)
    return
  }
  const {sector:s,time,tick}=flight, [val,unit]=format(distance(flight))
  const {wp,speed}=animation
  if(pilot)drawInstruments(flight,animation)
  label($('speed'),speed.toFixed(2)+'×')
  const system=systems[systemIndex(s+(wp>.53?1:0))]
  label($('sector'),'SECTOR '+String(s+1).padStart(2,'0'))
  label($('zone'),system[0]);label($('reading'),val);label($('unit'),unit)
  label($('next'),'次の宙域　'+metric(milestone(s+1)))
  $('fill').style.transform='scaleX('+Math.min(1,time/duration(s))+')'
  $('flash').style.background='#c7efff'
  $('flash').style.opacity=(reduced?.12:.83)*Math.pow(Math.max(0,1-Math.abs(wp-.55)*6),2)
  const intro=time<63 && s>0, message=$('message')
  message.style.opacity=(wp>.02&&wp<.5)||intro?1:0
  label(message.firstElementChild,wp>0?'WARP':system[0])
  label(message.lastElementChild,wp>0?'CHECKPOINT '+String(s+1).padStart(2,'0'):system[1])
  $('coach').hidden=tick>100 || s>0 || steering || keys.size>0
  $('stick').style.opacity=wp>.05?.16:steering?.pointer!==undefined?1:.73
}
function frame(now){
  const dt=clamp((now-last)/1000,0,.18)
  last=now
  if(document.hidden)return requestAnimationFrame(frame)
  if(phase==='flight'){
    elapsed+=dt;bank+=dt*HZ
    while(bank>=1 && phase==='flight'){bank--;tick()}
    if(dt>.045 && dt<.18){if(++slowFrames>24){app.soften();slowFrames=0}}
    else slowFrames=Math.max(0,slowFrames-1)
    render(bank)
  }else if(phase==='impact'){
    impactTime+=dt
    render(0);if(impactTime>.91)gameOver()
  }else if((!flight && now-lastRender>(reduced?450:1000/30)) ||
      (flight && now-lastRender>400)){
    if(!flight)elapsed+=Math.min(.1,(now-lastRender)/1000)
    render(0);lastRender=now
  }
  requestAnimationFrame(frame)
}
async function init(){
  locked=$('submit').disabled=true
  const ready=api('session').catch(e=>{if(e.status!==401||e.expired)fail(e.message)})
  try{
    const canvas=$('space')
    try {
      if(!canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance'}))throw Error()
      app=createScene(canvas)
      render(0)
    } catch {
      const fresh=canvas.cloneNode()
      canvas.replaceWith(fresh)
      app=software(fresh)
      render(0)
    }
    requestAnimationFrame(frame)
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();pause()})
    canvas.addEventListener('webglcontextrestored',()=>{app=createScene($('space'));render(0)})
  } catch {fail('3D表示を準備できません。WebGL 2 対応のブラウザで開いてください。')}
  const saved=await ready
  if(saved)home(saved)
  locked=$('submit').disabled=false
}
init()
