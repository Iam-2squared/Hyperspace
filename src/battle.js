import {EDGE,boundX,onMap,integrate,inside,openSpot,firstBlock} from './terrain.js'
export {CELL} from './terrain.js'
// X is horizontal. Y is the height of the feet above the one ground line.
// Only directions and actions go up the wire. Both peers sample the same motion.
export const RUN=396, STRIDE=4800, LEAP=440, SKILL=640, CHARGE=11000, REVIVE=2600
export const GROUND=0, APEX=128, DASH=520, BURST=114
export const RUSH_CD=2600, TAP_WINDOW=260, WINDUP=160, HALF=500, FULL=1000
const JUMP_SPEED=4*APEX/LEAP, GRAVITY=8*APEX/(LEAP*LEAP)
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(v,b))
export const distance=(a,b)=>Math.abs(a.x-b.x)
export const weapons={
  sword:{name:'剣',icon:'blade',art:'飛剣',style:'横斬り',
    attack:{reach:98,damage:12,delay:172,knock:14,duration:182},
    skill:{reach:544,speed:930,radius:23,height:43,damage:24,delay:205,knock:59,duration:254}},
  dual:{name:'双剣',icon:'twins',art:'回転刃',style:'高速連撃',
    attack:{reach:84,damage:8,delay:108,knock:7,duration:120},
    skill:{reach:402,speed:820,radius:24,height:50,damage:21,delay:152,knock:32,duration:204}},
  spear:{name:'槍',icon:'lance',art:'雷槍',style:'長い突き',
    attack:{reach:146,damage:16,delay:242,knock:21,duration:246},
    skill:{reach:678,speed:1190,radius:20,height:38,damage:27,delay:244,knock:70,duration:286}},
  bow:{name:'弓',icon:'archery',art:'貫通矢',style:'遠距離射撃',
    attack:{reach:558,speed:1080,radius:15,height:34,damage:10,delay:222,knock:10,duration:225},
    skill:{reach:880,speed:1400,radius:20,height:42,damage:22,delay:190,knock:45,duration:245}},
  axe:{name:'戦斧',icon:'axeIcon',art:'旋風斧',style:'大振り',
    attack:{reach:116,damage:20,delay:278,knock:40,duration:268},
    skill:{reach:512,speed:805,radius:30,height:55,damage:29,delay:310,knock:83,duration:336}},
  hammer:{name:'大槌',icon:'hammerIcon',art:'地裂波',style:'壁を一撃',
    attack:{reach:96,damage:25,delay:380,knock:80,duration:352,breaks:true},
    skill:{reach:384,speed:675,radius:31,height:62,damage:32,delay:360,knock:126,duration:378}},
  star:{name:'手裏剣',icon:'starIcon',art:'風魔手裏剣',style:'高速投げ',
    attack:{reach:368,speed:1210,radius:14,height:30,damage:7,delay:142,knock:4,duration:140},
    skill:{reach:736,speed:1520,radius:23,height:44,damage:19,delay:184,knock:39,duration:205}},
  staff:{name:'魔杖',icon:'staffIcon',art:'爆炎弾',style:'火球',
    attack:{reach:458,speed:750,radius:25,height:41,damage:15,delay:302,knock:22,duration:280},
    skill:{reach:608,speed:665,radius:32,height:64,damage:31,delay:315,knock:76,duration:320}}
}
export const ultimate={reach:248,damage:45,delay:470,knock:139,duration:552}
const flash={reach:292,speed:1700,radius:31,height:51,damage:22,delay:175,knock:88,duration:245}
// Full-charge properties are derived once here, never accepted over the wire.
const charged={
  sword:['天裂斬',40,1.45,1.25,2],
  dual:['双旋刃',36,1.50,1.38,2],
  spear:['雷貫槍',42,1.55,1.40,4],
  bow:['流星矢',37,1.85,1.35,2],
  axe:['暴風斧',46,1.36,1.20,3],
  hammer:['地砕震',49,1.55,1.18,5],
  star:['影手裏剣',34,1.55,1.45,2],
  staff:['太陽弾',48,1.46,1.17,2]
}
for(const [key,[name,damage,range,speed,walls]] of Object.entries(charged)){
  const w=weapons[key],s=w.skill
  w.chargedArt=name
  w.power={...s,reach:Math.round(s.reach*1.16),speed:Math.round(s.speed*1.12),
    damage:Math.round(s.damage*1.25),radius:s.radius+4,height:s.height+7,knock:s.knock*1.25,walls:1}
  w.full={...s,reach:Math.round(s.reach*range),speed:Math.round(s.speed*speed),damage,
    radius:s.radius+10,height:s.height+(key==='staff'?34:16),knock:s.knock*1.65,walls}
}
export const moveFor=(weapon,kind)=>kind==='ultimate'?ultimate:kind==='rush'?flash:weapons[weapon||'sword'][kind]
export const chargeLevel=(p,t)=>!p.focus?0:t-p.focus.t>=FULL?2:t-p.focus.t>=HALF?1:0
export function spawn(others,t,tiles){
  const alive=others.map(p=>pose(p,t,tiles)).filter(p=>p.hp)
  if(!alive.length)return {...openSpot(tiles,0),face:1}
  const origin=boundX(Math.round(alive[0].x))
  for(let slot=1;slot*82<=EDGE*2;slot++){
    for(const side of [1,-1]){
      const x=origin+side*slot*82
      if(Math.abs(x)<=EDGE&&!inside(tiles,x,GROUND)&&alive.every(p=>Math.abs(p.x-x)>58))return {x,y:GROUND,face:-side}
    }
  }
  return {...openSpot(tiles,origin),face:origin>0?-1:1}
}
export function createFighter(id,name,others,t,tiles){
  return {id,name,...spawn(others,t,tiles),t,vy:0,jumps:0,grounded:true,mx:0,walkEnd:0,leap:null,force:null,weapon:'sword',dashAt:0,rushAt:0,focus:null,
    hp:100,score:0,revive:0,safe:0,hit:0,swing:null,ready:0,skillAt:0,goldAt:t+CHARGE}
}
const travel=(f,t)=>1-(1-clamp((t-f.t)/f.ms))**3
function dx(p,start,end){
  const dt=Math.max(0,Math.min(p.walkEnd,end)-start)
  const f=p.force
  return p.mx*dt*RUN/1000+(f?f.x*(travel(f,end)-travel(f,start)):0)
}
export function pose(p,t,tiles){
  if(p.revive&&t>=p.revive){
    return {...p,...openSpot(tiles,p.home.x),face:p.home.face,hp:100,home:null,revive:0,safe:p.revive+1400,
      mx:0,vy:0,jumps:0,grounded:true,force:null,leap:null,swing:null,focus:null,dive:false,chain:null,hit:0,walkEnd:0,t}
  }
  t=Math.max(t,p.t)
  const f=p.force,motion=integrate(p,t,tiles,dx,GRAVITY)
  return {...p,...motion,leap:motion.grounded?null:p.leap,dive:!!p.dive&&!motion.grounded,
    force:f&&t<f.t+f.ms?f:null,mx:p.walkEnd>t?p.mx:0,t}
}
export function steer(p,mx,t){
  if(!p.hp)return
  p.mx=clamp(mx,-1,1);p.walkEnd=t+STRIDE
  if(Math.abs(p.mx)>.12){
    p.face=Math.sign(p.mx)
    if(p.chain&&p.chain.side!==p.face)p.chain=null
  }
}
export function dash(p,side,t){
  if(!p.hp||t<p.dashAt||Math.abs(side)!==1)return false
  p.face=side;p.dashAt=t+DASH
  p.chain={side,until:t+TAP_WINDOW+95}
  p.force={x:side*104,ms:BURST,t,burst:true}
  return true
}
export function rush(p,side,t){
  if(!p.hp||!p.chain||p.chain.side!==side||p.face!==side||t>p.chain.until||t<p.rushAt)return false
  p.chain=null;p.rushAt=t+RUSH_CD
  p.force={x:side*256,ms:214,t,burst:true,rush:true}
  p.safe=0;p.ready=Math.max(p.ready,t+flash.delay)
  p.swing={kind:'rush',weapon:p.weapon,t,face:side,combo:0}
  return true
}
export function focus(p,t){
  if(!p.hp||p.focus||t<p.skillAt)return false
  // Quick taps skip this message. The server measures the held interval
  // from the start of the long press and adds the fixed gesture threshold.
  p.focus={t:t-WINDUP,weapon:p.weapon}
  return true
}
export function drop(p){
  if(!p.hp||p.grounded||p.dive)return false
  p.vy=-1.64;p.dive=true
  return true
}
export function equip(p,key){
  if(!Object.hasOwn(weapons,key))return false
  // An existing swing or shot keeps the weapon with which it was started.
  // Changing weapons never resets the attack, skill or ultimate timers.
  if(p.weapon!==key)p.focus=null
  p.weapon=key
  return true
}
export function begin(p,kind,others,t){
  if(!p.hp)return false
  if(kind==='jump'){
    if(p.jumps>=2)return false
    p.jumps=(p.jumps||0)+1
    p.leap=t;p.liftX=p.x;p.liftY=p.y
    p.vy=JUMP_SPEED;p.grounded=false;p.dive=false
    return true
  }
  if(!['attack','skill','ultimate'].includes(kind)||(kind==='attack'&&p.focus)||t<p.ready||(kind!=='attack'&&t<p.skillAt)||
     (kind==='ultimate'&&t<p.goldAt))return false
  if(kind==='skill'&&p.focus?.weapon===p.weapon)kind=['skill','power','full'][chargeLevel(p,t)]
  p.focus=null
  const weapon=p.weapon||'sword',def=moveFor(weapon,kind)
  let face=p.face,closest=def.reach+1
  for(const q of others){
    if(q.id===p.id||!q.hp||Math.abs(q.y-p.y)>(def.height||48))continue
    const d=distance(p,q)
    if(d>=closest||d<.01)continue
    const side=Math.sign(q.x-p.x)
    if(p.mx&&side!==p.face)continue
    closest=d;face=side
  }
  p.face=face
  const chain=kind==='attack'&&p.swing?.kind==='attack'&&p.swing.weapon===weapon&&t-p.swing.t<580
  const combo=chain?(p.swing.combo+1)%3:0
  p.swing={kind,weapon,t,face,combo}
  p.safe=0;p.ready=t+def.delay+(combo===2?35:0)
  if(kind!=='attack'){
    p.skillSpan=kind==='full'?1100:kind==='power'?820:SKILL
    p.skillAt=t+p.skillSpan
  }
  if(kind==='ultimate')p.goldAt=t+CHARGE
  return true
}
function damage(p,q,others,t,attack,tiles){
  const {kind,face,combo,weapon}=attack,def=moveFor(weapon,kind)
  const amount=Math.min(q.hp,def.damage+(combo===2?6:0))
  q.hp-=amount;q.hit=t
  const side=kind==='ultimate'?Math.sign(q.x-p.x)||face:face
  q.force={x:side*def.knock*(combo===2?2.2:1),ms:kind==='ultimate'?330:155,t}
  if(!q.hp){
    q.mx=q.walkEnd=0;q.swing=null;q.revive=t+REVIVE;q.focus=q.chain=null;q.dive=false
    q.home=spawn([p,...others.filter(r=>r.id!==q.id)],q.revive,tiles)
    p.score++
  }
  return {id:q.id,x:q.x,y:q.y,amount,ko:!q.hp}
}
export function strike(p,others,t,tiles){
  const {kind,face,weapon}=p.swing,def=moveFor(weapon,kind),hits=[]
  if(def.speed)return hits
  const wall=kind!=='ultimate'&&firstBlock(tiles,p.x,p.y+39,face,def.reach)
  for(const q of others){
    if(!q.hp||q.safe>t||q.id===p.id)continue
    const gap=q.x-p.x,dy=q.y-p.y
    if(kind==='ultimate'){
      if(Math.hypot(gap,dy)>def.reach)continue
    }else if(gap*face<0||Math.abs(gap)>def.reach||(wall&&Math.abs(gap)>wall.gap)||Math.abs(dy)>48)continue
    hits.push(damage(p,q,others,t,p.swing,tiles))
  }
  if(hits.length&&kind!=='ultimate')p.goldAt=Math.max(t,p.goldAt-1000)
  return hits
}
// Projectiles fly level at the launch height, independent of the owner.
// A normal arrow stops on impact. Skills travel on, hitting each opponent once.
export function launch(p,n){
  const {kind,weapon,face,t,combo}=p.swing,def=moveFor(weapon,kind)
  if(!def.speed)return null
  return {id:p.id+'/'+t+'/'+n,by:p.id,weapon,kind,face,t,combo,x:p.x,y:p.y,
    end:t+Math.max(1,Math.ceil(Math.min(def.reach,EDGE-face*p.x)*1000/def.speed))}
}
export function shotX(s,t){
  const def=moveFor(s.weapon,s.kind)
  return boundX(s.x+s.face*Math.min(def.reach,Math.max(0,t-s.t)*def.speed/1000))
}
// Predict only until the next contact. Re-plan on every change of path.
// Solve constant velocity directly. For jumps and impulses use 4 ms
// samples, smaller than an arrow's width even in a head-on dash.
export function contact(s,q,now,tiles){
  if(!q.hp||q.id===s.by||q.safe>=s.end)return Infinity
  const def=moveFor(s.weapon,s.kind),start=Math.max(now,s.t,q.safe)
  const gap=(q.x-s.x)*s.face
  const drift=RUN*(s.end-start)/1000+Math.abs(q.force?.x||0)+def.radius
  if(gap< -drift||gap>def.reach+drift)return Infinity
  if(!q.force&&q.grounded&&(!q.mx||(!tiles?.size&&(q.walkEnd<=start||q.walkEnd>=s.end)))){
    if(Math.abs(s.y-q.y)>def.height)return Infinity
    const relative=(q.x+dx(q,q.t,start)-shotX(s,start))*s.face
    if(relative< -def.radius)return Infinity
    const speed=def.speed-(q.walkEnd>start?q.mx*RUN*s.face:0)
    const at=start+Math.ceil(1000*Math.max(0,relative-def.radius)/speed)
    return at<s.end?at:Infinity
  }
  const point={...pose(q,start,tiles)}
  for(let t=start;t<s.end;t+=4){
    const gap=(point.x-s.x)*s.face-(t-s.t)*def.speed/1000
    if(Math.abs(gap)<=def.radius&&Math.abs(point.y-s.y)<=def.height)return t
    Object.assign(point,integrate(point,t+4,tiles,dx,GRAVITY))
    point.t=t+4
  }
  return Infinity
}
export function impact(p,q,others,t,shot,first,tiles){
  if(first)p.goldAt=Math.max(t,p.goldAt-1000)
  return damage(p,q,others,t,shot,tiles)
}
export function validCommand(m){
  if(!m||typeof m!=='object'||!Number.isSafeInteger(m.n)||m.n<1)return false
  if(m.a==='build'||m.a==='chip'){
    if(!Number.isSafeInteger(m.i)||!Number.isSafeInteger(m.j)||!onMap(m.i,m.j))return false
    if(m.more===undefined)return true
    return m.a==='build'&&Array.isArray(m.more)&&m.more.length<=7&&m.more.every(pair=>
      Array.isArray(pair)&&pair.length===2&&pair.every(Number.isSafeInteger)&&onMap(...pair))
  }
  if(m.a==='move')return Number.isFinite(m.x)&&Math.abs(m.x)<=1&&m.y===undefined
  if(m.a==='dash'||m.a==='rush')return m.x===1||m.x===-1
  if(m.a==='equip')return typeof m.weapon==='string'&&Object.hasOwn(weapons,m.weapon)
  return ['attack','release','jump','drop','focus','cancel','skill','ultimate','practice'].includes(m.a)
}
