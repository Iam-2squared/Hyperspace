import {world} from './world.js'
import {renderer} from './draw.js'
import {overview} from './overview.js'
import {clamp,SKILL,CHARGE,CELL,STRIDE,weapons} from './battle.js'
import {sfx} from './sound.js'
const $=id=>document.getElementById(id)
const audio=sfx(),view=renderer($('field')),menu=$('menu'),hud=overview()
let user=null,locked=false,messageTimer,stick=null,dx=0,previous='',sent=0
let pendingSkill=0,tapTime=0,attackUntil=0,jumpUntil=0,lastHp=-1,lastStatus=0
let lastFlick=0,flickDir=0,stickDir=0,selected=null,preferred=null
let builder=null,repeating=false
const keys=new Set(),touches=new Map()
const armory=Object.keys(weapons)
const skillIcons={sword:'flying',dual:'orbit',spear:'arts',bow:'wind',axe:'twister',hammer:'quake',star:'orbit',staff:'flame'}
const doubleTap=240
const fail=msg=>{$('error').textContent=msg}
function toast(message,ms=1950){
  clearTimeout(messageTimer);$('message').textContent=message;$('message').hidden=false
  if(ms)messageTimer=setTimeout(()=>$('message').hidden=true,ms)
}
function device(){
  let value
  try{value=localStorage.getItem('hyperspace.device')}catch{}
  if(!/^[A-Za-z0-9_-]{43}$/.test(value)){
    value=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll('+','-').replaceAll('/','_').slice(0,43)
    try{localStorage.setItem('hyperspace.device',value)}catch{}
  }
  return value
}
// A local hint only. The WebSocket upgrade always checks the HttpOnly
// session with KGS, including on re-entry and renewal.
function remember(yes){
  try{localStorage.setItem('stick.resume',yes?'1':'0')}catch{}
}
async function api(action,data={}){
  const control=new AbortController(),timer=setTimeout(()=>control.abort(),12000)
  try{
    const res=await fetch('/api/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
      cache:'no-store',body:JSON.stringify(data),signal:control.signal})
    const obj=await res.json()
    if(!res.ok)throw Object.assign(Error(obj.error),{status:res.status})
    return obj
  }catch(e){
    if(e.status)throw e
    throw Error('通信できません。接続を確認してください。')
  }finally{clearTimeout(timer)}
}
function reveal(yes){
  $('pin').type=yes?'text':'password'
  $('reveal').setAttribute('aria-label',yes?'PINを隠す':'PINを表示')
}
$('reveal').onclick=()=>reveal($('pin').type!=='text')
for(const btn of document.querySelectorAll('.sound')){
  btn.onclick=()=>{
    audio.toggle()
    for(const button of document.querySelectorAll('.sound')){
      button.querySelector('use').setAttribute('href',audio.on?'#audio':'#silent')
      button.classList.toggle('on',audio.on)
      button.setAttribute('aria-label',audio.on?'音をオフ':'音をオン')
      const span=button.querySelector('span')
      if(span)span.textContent=audio.on?'オン':'オフ'
    }
  }
}
function refreshCount(){
  hud.ranks(room)
  const training=room.players.has('dummy'),count=String(room.count)
  if($('online').textContent===count&&$('practice').classList.contains('on')===training&&
     $('practice').hidden===(room.count!==1))return
  $('online').textContent=count
  $('practice').hidden=room.count!==1
  $('practice').classList.toggle('on',training)
  $('practice').querySelector('span').textContent=training?'オン':'オフ'
}
const room=world({
  ready(){
    clearInput(false);view.reset();hud.refresh();lastStatus=0;lastHp=-1
    const player=room.players.get(room.me)
    user={name:player.name};remember(true)
    if(preferred&&preferred!==player.weapon)room.input('equip',preferred)
    showWeapon(preferred||player.weapon||'sword')
    $('homeScreen').hidden=true;$('arena').hidden=false;$('message').hidden=true
    $('play').disabled=false;fail('')
    window.scrollTo(0,0)
    document.body.classList.add('playing')
  },
  count:refreshCount,
  terrain(changes,t){
    hud.refresh()
    const sound=view.terrain(changes,t)
    if(sound)audio.play(sound)
  },
  blocked(){toast('ここにはブロックを置けません',950)},
  swing(key){if(repeating)audio.play('attack',key)},
  damage(msg){
    if(view.damage(msg,room.now()))audio.play('hit')
    if(msg.by===room.me&&msg.hits.some(h=>h.ko&&h.id!=='dummy'))toast('撃破！　'+room.players.get(room.me).score+' KO')
  },
  check:()=>api('session'),
  wait(){clearInput(false);if($('arena').hidden)fail('ワールドに接続しています…');else toast('再接続中…',0)},
  replaced(){home('別の画面で参戦しました。')},
  expired(){remember(false);user=null;home('ログインの有効期限が切れました。')},
  offline(){home('接続できませんでした。もう一度ワールドに入ってください。')}
})
function home(error=''){
  room.close();view.reset();clearInput(false)
  if(menu.open)menu.close()
  $('arena').hidden=true;$('homeScreen').hidden=false
  $('login').hidden=!!user;$('lobby').hidden=!user
  $('submit').disabled=false
  if(!user)preferred=null
  $('play').disabled=false
  document.body.classList.remove('playing')
  $('yourName').textContent=user?.name||''
  $('pin').value='';reveal(false)
  fail(error)
}
function join(){
  if(!user)return
  $('play').disabled=true;fail('')
  room.open()
}
$('login').onsubmit=async e=>{
  e.preventDefault()
  if(locked||user)return
  locked=$('submit').disabled=true
  fail('')
  const auth={cohortCode:$('cohort').value,attendanceNumber:Number($('number').value),accountPin:$('pin').value,attemptId:device()}
  $('pin').value='';reveal(false)
  try{
    user=await api('login',auth)
    remember(true);audio.play('tap');join()
  }catch(e){fail(e.message)}
  finally{locked=$('submit').disabled=false}
}
$('play').onclick=join
$('logout').onclick=async()=>{
  if(locked)return
  locked=$('logout').disabled=$('play').disabled=true
  try{
    await api('logout')
    remember(false);user=null;home()
  }catch(e){fail(e.message)}
  finally{locked=$('logout').disabled=$('play').disabled=false}
}
const titles={options:'設定',armory:'武器を変更',ranking:'キルランキング',atlas:'全体マップ'}
function openMenu(page){
  if(menu.open||!room.me)return
  clearInput()
  menu.dataset.page=page
  $('menuTitle').textContent=titles[page]
  for(const key of Object.keys(titles))$(key).hidden=key!==page
  audio.play('tap');menu.showModal()
  menu.scrollTop=0
  if(page==='ranking')hud.ranks(room)
  if(page==='atlas')hud.refresh()
}
$('settings').onclick=()=>openMenu('options')
$('weapon').onclick=()=>openMenu('armory')
$('mapButton').onclick=()=>openMenu('atlas')
$('rank').onclick=()=>openMenu('ranking')
$('close').onclick=()=>{menu.close();audio.play('tap')}
function showWeapon(key){
  if(key===selected)return
  selected=key
  const item=weapons[key]
  for(const id of ['weapon','lobbyWeapon'])$(id).querySelector('use').setAttribute('href','#'+item.icon)
  $('lobbyWeapon').querySelector('b').textContent=item.name
  $('weapon').querySelector('strong').textContent=item.name
  $('weapon').setAttribute('aria-label','武器を変更、現在は'+item.name)
  $('attack').querySelector('use').setAttribute('href',key==='sword'?'#strike':'#'+item.icon)
  $('skill').querySelector('use').setAttribute('href','#'+skillIcons[key])
  for(const el of $('loadout').children)el.setAttribute('aria-pressed',String(el.dataset.key===key))
}
function choose(key){
  if(!room.me||!key)return
  if(menu.open)menu.close()
  clearTimeout(pendingSkill);pendingSkill=tapTime=0
  preferred=key
  if(key!==selected){room.input('equip',key);showWeapon(key)}
  audio.play('tap')
}
armory.forEach((key,index)=>{
  const w=weapons[key],button=document.createElement('button')
  button.className='pick';button.dataset.key=key
  const icon=(name,cls='')=>'<svg class="'+cls+'"><use href="#'+name+'"/></svg>'
  button.innerHTML='<i>'+(index+1)+'</i>'+icon('tick','selected')+icon(w.icon,'tool')+
    '<strong>'+w.name+'</strong><small>'+w.style+'</small><span class="art">'+icon(skillIcons[key])+w.art+'</span>'
  button.onclick=()=>choose(key)
  $('loadout').append(button)
})
function setView(mode){
  const scale={near:1.36,wide:1,far:.79}
  if(!Object.hasOwn(scale,mode))mode='wide'
  view.setZoom(scale[mode])
  for(const el of $('vision').querySelectorAll('button'))el.setAttribute('aria-pressed',String(el.dataset.zoom===mode))
  try{localStorage.setItem('stick.view',mode)}catch{}
}
let savedView
try{savedView=localStorage.getItem('stick.view')}catch{}
setView(savedView)
for(const el of $('vision').querySelectorAll('button'))el.onclick=()=>{setView(el.dataset.zoom);audio.play('tap')}
$('practice').onclick=()=>{
  if(room.count===1)room.input('practice')
  menu.close()
}
$('leave').onclick=()=>home()
menu.onclick=e=>{
  const r=menu.getBoundingClientRect()
  if(e.target===menu&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))menu.close()
}
const enabled=()=>room.me&&!menu.open&&!document.hidden
const attacking=()=>keys.has('j')||[...touches.values()].includes('attack')
function endRepeat(sync=true){
  if(!repeating)return
  repeating=false
  if(sync)room.input('release')
}
function clearInput(sync=true){
  endRepeat(sync)
  dx=0;stick=null;keys.clear();touches.clear()
  builder=null;view.hover()
  jumpUntil=attackUntil=tapTime=lastFlick=flickDir=stickDir=0;clearTimeout(pendingSkill);pendingSkill=0
  $('thumb').style.transform=''
  for(const button of $('actions').children)button.classList.remove('active')
  if(sync&&room.me)move(true)
  previous=''
}
const pressed=(...list)=>list.some(k=>keys.has(k))?1:0
function move(force=false){
  const x=clamp(dx+pressed('d','arrowright')-pressed('a','arrowleft'),-1,1)
  const n=performance.now()
  let ix=Math.round(x*16)/16
  // Suppress thumb jitter, but never defer starting, reversing or stopping.
  if(ix&&previous&&Math.sign(ix)===Math.sign(previous)){
    if(Math.abs(x-previous)<.048)ix=previous
    if(!force&&n-sent<95&&ix!==previous)return
  }
  if(ix===previous&&(!(ix||repeating)||n-room.lastInput<STRIDE-800))return
  if(previous===''&&!ix){previous=0;return}
  room.input('move',ix);previous=ix;sent=n
}
function flick(side){
  const n=performance.now()
  if(flickDir===side&&n-lastFlick<=doubleTap){
    flickDir=lastFlick=0
    const t=room.now(),p=room.self(t)
    if(p?.hp&&t>=(p.dashAt||0)){room.input('dash',side);audio.play('dash')}
  }else{flickDir=side;lastFlick=n}
}
function drag(e){
  const r=$('pad').getBoundingClientRect(),reach=r.width*.275
  const x=(e.clientX-r.left-r.width*.5)/reach
  dx=Math.abs(x)<.105?0:Math.sign(x)*clamp(Math.abs(x)*1.33+.12)
  $('thumb').style.transform='translateX('+clamp(x,-1,1)*reach+'px)'
  move()
  if(!dx)stickDir=0
  if(Math.abs(dx)>.54&&stickDir!==Math.sign(dx)){stickDir=Math.sign(dx);flick(stickDir)}
}
const pad=$('pad')
const field=$('field')
field.onpointerdown=e=>{
  if(!enabled()||e.button!==0||builder!==null||!room.self(room.now())?.hp)return
  const tile=view.point(e.clientX,e.clientY)
  if(!tile)return
  e.preventDefault()
  builder={id:e.pointerId,tile,x:e.clientX,y:e.clientY}
  field.setPointerCapture(builder.id)
  view.hover(e.clientX,e.clientY)
}
field.onpointermove=e=>{
  if(enabled()&&(e.pointerId===builder?.id||(builder===null&&e.pointerType==='mouse')))
    view.hover(e.clientX,e.clientY)
}
field.onpointerleave=()=>{if(builder===null)view.hover()}
field.onpointercancel=field.onlostpointercapture=e=>{
  if(e.pointerId===builder?.id){builder=null;view.hover()}
}
field.onpointerup=e=>{
  if(e.pointerId!==builder?.id)return
  const tile=Math.hypot(e.clientX-builder.x,e.clientY-builder.y)<10?builder.tile:view.point(e.clientX,e.clientY)
  builder=null;view.hover()
  if(enabled()&&tile&&room.self(room.now())?.hp)room.tapTile(tile)
}
pad.onpointerdown=e=>{
  if(!enabled()||stick!==null)return
  e.preventDefault();stick=e.pointerId;pad.setPointerCapture(stick);drag(e)
}
pad.onpointermove=e=>{if(e.pointerId===stick)drag(e)}
pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
  if(e.pointerId!==stick)return
  stick=null;stickDir=dx=0;$('thumb').style.transform='';move(true)
}
function action(a,buffer=true){
  if(!enabled())return
  const t=room.now(),p=room.self(t)
  if(!p?.hp)return
  if(a==='jump'){
    if(p.jumps<2){jumpUntil=0;room.input(a);audio.play(p.jumps?'double':'jump')}
    else if(buffer&&p.vy<0)jumpUntil=t+65
    return
  }
  if(a==='attack'){
    if(repeating)return
    if(t<p.ready||pendingSkill){if(buffer)attackUntil=t+82;return}
    repeating=!buffer&&!attackUntil&&attacking()
    attackUntil=0;room.input(a,repeating);audio.play(a,p.weapon)
    return
  }
  if(t<p.skillAt)return
  endRepeat()
  const cast=kind=>{
    pendingSkill=0
    if(!enabled())return
    const now=room.now(),q=room.self(now)
    if(!q?.hp||now<q.skillAt)return
    if(now<q.ready){
      pendingSkill=setTimeout(()=>cast(kind),q.ready-now+6);return
    }
    room.input(kind);audio.play(kind,q.weapon)
  }
  if(t>=p.goldAt){
    if(pendingSkill&&t-tapTime<=doubleTap){
      clearTimeout(pendingSkill);tapTime=0;cast('ultimate')
    }else if(!pendingSkill){
      tapTime=t;pendingSkill=setTimeout(()=>cast('skill'),doubleTap)
    }
  }else if(!pendingSkill)cast('skill')
}
function activeButton(id,on){
  $(id).classList.toggle('active',on)
  if(on)action(id)
  else if(id==='attack'&&!attacking())endRepeat()
}
for(const button of $('actions').children){
  const id=button.id
  button.onpointerdown=e=>{
    if(!enabled())return
    e.preventDefault()
    button.setPointerCapture(e.pointerId);touches.set(e.pointerId,id)
    activeButton(id,true)
  }
  button.onpointercancel=button.onlostpointercapture=button.onpointerup=e=>{
    if(!touches.delete(e.pointerId))return
    if(![...touches.values()].includes(id))activeButton(id,false)
  }
  button.onclick=e=>{if(e.detail===0&&enabled())action(id)}
}
const controls={j:'attack',k:'skill',' ':'jump',w:'jump',arrowup:'jump'}
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return
  const k=e.key.toLowerCase()
  if(room.me&&(!menu.open||!$('armory').hidden)&&/^[1-8]$/.test(k)){
    e.preventDefault();if(!e.repeat)choose(armory[Number(k)-1]);return
  }
  const page={r:'ranking',m:'atlas',e:'armory'}[k]
  if(page&&!e.repeat&&menu.open&&menu.dataset.page===page){e.preventDefault();menu.close();return}
  if(!enabled())return
  if(page&&!e.repeat){e.preventDefault();openMenu(page);return}
  if(!['arrowleft','arrowright','arrowup','w','a','d','j','k',' ','escape','e'].includes(k))return
  e.preventDefault()
  if(e.repeat)return
  if(k==='escape'){openMenu('options');return}
  keys.add(k)
  if(controls[k])activeButton(controls[k],true)
  else{move();flick(k==='a'||k==='arrowleft'?-1:1)}
})
document.addEventListener('keyup',e=>{
  const k=e.key.toLowerCase()
  if(!keys.delete(k))return
  if(controls[k])activeButton(controls[k],false)
  else if(enabled())move(true)
})
$('arena').oncontextmenu=e=>e.preventDefault()
window.addEventListener('blur',()=>clearInput())
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput()})
window.addEventListener('pagehide',()=>{if(!$('arena').hidden)room.close()})
window.addEventListener('pageshow',e=>{if(e.persisted&&user&&!$('arena').hidden)join()})
function status(p,t){
  showWeapon(p.weapon||'sword')
  if(lastHp!==p.hp){
    $('hp').textContent=p.hp;$('health').setAttribute('aria-valuenow',p.hp)
    $('life').style.transform='scaleX('+p.hp/100+')'
    $('life').style.backgroundColor=p.hp<=25?'#ff6763':p.hp<=50?'#ffc642':'#6deb98'
    $('ko').hidden=!!p.hp
    if(!p.hp)clearInput(false)
    lastHp=p.hp
  }
  if(!p.hp)$('respawn').textContent=Math.ceil((p.revive-t)/1000)+'秒後に復活'
  const x=String(Math.round(p.x/CELL)),y=String(Math.round(p.y/CELL))
  if($('x').textContent!==x)$('x').textContent=x
  if($('y').textContent!==y)$('y').textContent=y
  const left=String(2-p.jumps)
  if($('jump').dataset.left!==left){
    $('jump').dataset.left=left
    $('jump').setAttribute('aria-label','ジャンプ、残り'+left+'回')
  }
  const gold=1-clamp((p.goldAt-t)/CHARGE),cd=1-clamp((p.skillAt-t)/SKILL)
  const skill=$('skill')
  skill.classList.toggle('cooling',cd<1)
  skill.classList.toggle('charged',gold>=1)
  skill.style.setProperty('--amount',gold*360+'deg')
  skill.style.setProperty('--cd',cd*360+'deg')
  const caption=gold>=1?'技 ×2':'技',label='技、'+weapons[selected].art+(gold>=1?'、ダブルタップで必殺技':'')
  if(skill.querySelector('b').textContent!==caption)skill.querySelector('b').textContent=caption
  if(skill.getAttribute('aria-label')!==label)skill.setAttribute('aria-label',label)
}
function loop(time){
  requestAnimationFrame(loop)
  if(!room.me||document.hidden)return
  if(enabled()){
    move()
    const now=room.now()
    if(jumpUntil>=now)action('jump',false)
    if(!pendingSkill&&!repeating&&(attackUntil>=now||attacking()))action('attack',false)
  }
  const t=room.now(),list=room.frames(t)
  const area=view.draw(list,t,room.projectiles(t),room.tiles)
  hud.update(list,room.tiles,area,time)
  if(time-lastStatus>30){status(list[0],t);lastStatus=time}
}
requestAnimationFrame(loop)
async function start(){
  let resume
  try{
    resume=localStorage.getItem('stick.resume')??(localStorage.getItem('hyperspace.device')?'1':'0')
  }catch{}
  if(resume==='1'){room.open();return}
  if(resume==null){
    // Browsers with disabled storage may still have a valid session cookie.
    try{user=await api('session');join();return}
    catch(e){if(e.status!==401)fail(e.message)}
  }
  $('submit').disabled=false
}
start()
