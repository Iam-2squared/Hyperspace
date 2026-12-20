// X is horizontal. Y is the height of the feet above the one ground line.
// Only directions and actions go up the wire. Both peers sample the same motion.
export const RUN=396, STRIDE=1100, LEAP=440, SKILL=640, CHARGE=11000, REVIVE=2600
export const GROUND=0, APEX=128, CELL=32, DASH=520, BURST=114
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
    skill:{reach:880,speed:1400,radius:20,height:42,damage:22,delay:190,knock:45,duration:245}}
}
export const ultimate={reach:248,damage:45,delay:470,knock:139,duration:552}
export const moveFor=(weapon,kind)=>kind==='ultimate'?ultimate:weapons[weapon||'sword'][kind]
export function spawn(others,t){
  const alive=others.map(p=>pose(p,t)).filter(p=>p.hp)
  if(!alive.length)return {x:0,y:GROUND,face:1}
  const origin=Math.round(alive[0].x)
  for(let slot=1; ;slot++){
    for(const side of [1,-1]){
      const x=origin+side*slot*82
      if(alive.every(p=>Math.abs(p.x-x)>58))return {x,y:GROUND,face:-side}
    }
  }
}
export function createFighter(id,name,others,t){
  return {id,name,...spawn(others,t),t,mx:0,walkEnd:0,leap:null,force:null,weapon:'sword',dashAt:0,
    hp:100,score:0,revive:0,safe:0,hit:0,swing:null,ready:0,skillAt:0,goldAt:t+CHARGE}
}
function footY(p,t){
  if(p.leap==null||t<=p.leap||t>=p.leap+LEAP)return GROUND
  const u=(t-p.leap)/LEAP
  return GROUND+4*APEX*u*(1-u)
}
const travel=(f,t)=>1-(1-clamp((t-f.t)/f.ms))**3
function xAt(p,t){
  const dt=Math.max(0,Math.min(p.walkEnd,t)-p.t)*RUN/1000
  const f=p.force
  return p.x+p.mx*dt+(f?f.x*(travel(f,t)-travel(f,p.t)):0)
}
export function pose(p,t){
  if(p.revive&&t>=p.revive){
    return {...p,x:p.home.x,y:GROUND,face:p.home.face,hp:100,home:null,revive:0,safe:p.revive+1400,
      mx:0,force:null,leap:null,swing:null,hit:0,walkEnd:0,t}
  }
  const f=p.force
  return {...p,x:xAt(p,t),y:footY(p,t),
    force:f&&t<f.t+f.ms?f:null,mx:p.walkEnd>t?p.mx:0,t}
}
export function steer(p,mx,t){
  if(!p.hp)return
  p.mx=clamp(mx,-1,1);p.walkEnd=t+STRIDE
  if(Math.abs(p.mx)>.12)p.face=Math.sign(p.mx)
}
export function dash(p,side,t){
  if(!p.hp||t<p.dashAt||Math.abs(side)!==1)return false
  p.face=side;p.dashAt=t+DASH
  p.force={x:side*104,ms:BURST,t,burst:true}
  return true
}
export function equip(p,key){
  if(!Object.hasOwn(weapons,key))return false
  // An existing swing or shot keeps the weapon with which it was started.
  // Changing weapons never resets the attack, skill or ultimate timers.
  p.weapon=key
  return true
}
export function begin(p,kind,others,t){
  if(!p.hp)return false
  if(kind==='jump'){
    if(p.leap!=null&&t-p.leap<LEAP)return false
    p.leap=t
    return true
  }
  if(!['attack','skill','ultimate'].includes(kind)||t<p.ready||(kind!=='attack'&&t<p.skillAt)||
     (kind==='ultimate'&&t<p.goldAt))return false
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
  if(kind!=='attack')p.skillAt=t+SKILL
  if(kind==='ultimate')p.goldAt=t+CHARGE
  return true
}
function damage(p,q,others,t,attack){
  const {kind,face,combo,weapon}=attack,def=moveFor(weapon,kind)
  const amount=Math.min(q.hp,def.damage+(combo===2?6:0))
  q.hp-=amount;q.hit=t
  const side=kind==='ultimate'?Math.sign(q.x-p.x)||face:face
  q.force={x:side*def.knock*(combo===2?2.2:1),ms:kind==='ultimate'?330:155,t}
  if(!q.hp){
    q.mx=q.walkEnd=0;q.swing=null;q.revive=t+REVIVE
    q.home=spawn([p,...others.filter(r=>r.id!==q.id)],q.revive)
    p.score++
  }
  return {id:q.id,x:q.x,y:q.y,amount,ko:!q.hp}
}
export function strike(p,others,t){
  const {kind,face,weapon}=p.swing,def=moveFor(weapon,kind),hits=[]
  if(def.speed)return hits
  for(const q of others){
    if(!q.hp||q.safe>t||q.id===p.id)continue
    const gap=q.x-p.x,dy=q.y-p.y
    if(kind==='ultimate'){
      if(Math.hypot(gap,dy)>def.reach)continue
    }else if(gap*face<0||Math.abs(gap)>def.reach||Math.abs(dy)>48)continue
    hits.push(damage(p,q,others,t,p.swing))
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
    end:t+Math.ceil(def.reach*1000/def.speed)}
}
export function shotX(s,t){
  const def=moveFor(s.weapon,s.kind)
  return s.x+s.face*Math.min(def.reach,Math.max(0,t-s.t)*def.speed/1000)
}
// Predict only until the next contact. Re-plan on every change of path.
// Solve constant velocity directly. For jumps and impulses use 4 ms
// samples, smaller than an arrow's width even in a head-on dash.
export function contact(s,q,now){
  if(!q.hp||q.id===s.by||q.safe>=s.end)return Infinity
  const def=moveFor(s.weapon,s.kind),start=Math.max(now,s.t,q.safe)
  const gap=(q.x-s.x)*s.face
  const drift=RUN*(s.end-start)/1000+Math.abs(q.force?.x||0)+def.radius
  if(gap< -drift||gap>def.reach+drift)return Infinity
  if(!q.force&&(q.leap==null||start>=q.leap+LEAP)&&(!q.mx||q.walkEnd<=start||q.walkEnd>=s.end)){
    if(s.y>def.height)return Infinity
    const relative=(xAt(q,start)-shotX(s,start))*s.face
    if(relative< -def.radius)return Infinity
    const speed=def.speed-(q.walkEnd>start?q.mx*RUN*s.face:0)
    const at=start+Math.ceil(1000*Math.max(0,relative-def.radius)/speed)
    return at<s.end?at:Infinity
  }
  for(let t=start;t<s.end;t+=4){
    const dx=(xAt(q,t)-s.x)*s.face-(t-s.t)*def.speed/1000
    if(Math.abs(dx)<=def.radius&&Math.abs(footY(q,t)-s.y)<=def.height)return t
  }
  return Infinity
}
export function impact(p,q,others,t,shot,first){
  if(first)p.goldAt=Math.max(t,p.goldAt-1000)
  return damage(p,q,others,t,shot)
}
export function validCommand(m){
  if(!m||typeof m!=='object'||!Number.isSafeInteger(m.n)||m.n<1)return false
  if(m.a==='move')return Number.isFinite(m.x)&&Math.abs(m.x)<=1&&m.y===undefined
  if(m.a==='dash')return m.x===1||m.x===-1
  if(m.a==='equip')return typeof m.weapon==='string'&&Object.hasOwn(weapons,m.weapon)
  return ['attack','jump','skill','ultimate','practice'].includes(m.a)
}
