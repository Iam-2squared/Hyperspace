// One simulation for the display and the Worker. Only quantized pilot commands
// cross the network. Timings, field generation and hits are independent of FPS.
export const HZ = 30, WARP = 84
export const LIGHT = 299792.458
const YEAR = 86400 * 365.25
const MILESTONES = [0, 1, 60, 3600, 86400, 30 * 86400, YEAR]
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export function duration(s) { return (20 + Math.min(s, 5) * 2) * HZ }
export function milestone(s) {
  return LIGHT * (MILESTONES[s] ?? YEAR * (s-5) ** 3)
}
export function distance(f) {
  const n = duration(f.sector)
  const t = Math.min(1, f.time/n)
  const w = clamp((f.time-n)/WARP, 0, 1)
  const a = milestone(f.sector), b = milestone(f.sector+1)
  // A jump earns the last ~half of each leg. Reach the next exact unit at exit.
  const fraction = .48 * t * (.68 + .32 * t) + .52 * w*w*(3-2*w)
  return w===1 ? b : a + (b-a) * fraction
}
const units = [[YEAR,'光年'], [86400,'光日'], [3600,'光時'], [60,'光分'], [1,'光秒']]
export function format(km) {
  const [mult, label] = units.find(([m]) => km >= m*LIGHT) || [0,'km']
  const value = mult ? km/(LIGHT*mult) : Math.floor(km)
  return [value.toLocaleString('en-US', {minimumFractionDigits:mult?3:0,maximumFractionDigits:mult?3:0}),label]
}
export function command(x,y) {
  const mag = Math.max(1,Math.hypot(x,y))
  return (Math.round(x*7/mag)+7) | ((Math.round(y*7/mag)+7)<<4)
}
export const ZERO = command(0,0)

// Motion is measured in scene units. Warp distances are astronomical and are
// scored separately. Derive elapsed cruise time from sector and local tick so
// a single checkpoint can be replayed without simulating all earlier sectors.
export function cruiseTime(s,tick) {
  const start=s<5?s*(19+s):120+(s-5)*30
  return start+clamp(tick,0,duration(s))/HZ
}
const RAMP=105, GAIN=2.4, BASE=3.4
export function speedAt(s,tick) {
  const t=cruiseTime(s,tick)
  return 1+GAIN*(1-(RAMP/(RAMP+t))**2)
}
// Exact integral of speedAt. All objects, including distant dust, move by
// the same amount regardless of display frame rate. Approach speed is capped
// asymptotically so high-sector pilots still have time to manoeuvre.
export function travelAt(s,tick) {
  const t=cruiseTime(s,tick)
  return t+GAIN*t*t/(RAMP+t)
}
export function zAt(a,time) {
  return BASE*(travelAt(a.sector,time)-a.mark)
}
export function spinAt(a,time) {
  return (a.angle||0)+(time-a.at)*(a.spin||0)/HZ
}
export function createFlight(seed,sector=0) {
  return {seed:seed>>>0, tick:0, sector,time:0, next:sector?13:14+(seed>>>0)%14, wave:0,
    x:0,y:0,vx:0,vy:0,obstacles:[],dead:false}
}

function wave(f) {
  const s=f.sector, speed=speedAt(s,f.time)
  const eta=Math.max(38,Math.round(103/speed))
  const end=duration(s),hit=f.time+eta
  if(hit>end-10){f.next=end+1;return}
  const rng=random(f.seed ^ Math.imul(s+1,0x211f7dd) ^ Math.imul(f.wave+1,0x493d9af))
  function add(x,y,size,at,kind){
    const r=size*(kind==='satellite'?1.36:kind==='hull'?1.16:1)
    if(f.obstacles.some(a=>Math.abs(a.at-at)<16 && (a.x-x)**2+(a.y-y)**2<(a.r+r+.27)**2))return false
    f.obstacles.push({x,y,r,at,born:f.time,sector:s,kind,mark:travelAt(s,at),
      key:(rng()*4294967296)>>>0,angle:(rng()-.5)*Math.PI,
      spin:(rng()<.5?-1:1)*(.42+rng()*.93)})
    return true
  }
  // The first formation always shows both an asteroid and a damaged satellite.
  // Each subsequent group has a moving gap and one object on the former course.
  const n=f.wave, kinds=['rock','satellite','rock','cargo','rock','hull']
  const main=kinds[n%kinds.length]
  const x=f.x+(rng()-.5)*.16,y=f.y+(rng()-.5)*.16
  add(x,y,.216+rng()*.084,hit,main)
  if(n===0){
    add(x>.06?-.97:.97,.37,.266,hit-7,'satellite')
    add(x>.06?.96:-.96,-.49,.242,hit+4,'rock')
  }else{
    const count=2+Math.min(3,Math.floor(s*.58))
    for(let i=0;i<count;i++) {
      const at=Math.min(end-7,hit+Math.round((rng()-.5)*17))
      add((rng()-.5)*2.68,(rng()-.5)*2.4,.155+rng()*.135,at,kinds[(n+i+2)%kinds.length])
    }
  }
  f.next+=Math.max(21,Math.round((58+rng()*8)/speed**.9))
  f.wave++
}

// Rotating collision shapes in local coordinates. The solar wings of a dead
// satellite and the separated ends of a hull only hit where material exists.
const shapes={
  rock:[[0,0,.94]],
  satellite:[[0,0,.39],[-.5,0,.20],[.5,0,.20],[-.8,0,.21],[.8,0,.21]],
  cargo:[[0,0,.70],[-.45,0,.47],[.45,0,.47]],
  hull:[[0,0,.53],[-.46,.1,.4],[.48,-.1,.45]]
}
export function contact(a,x,y,z=0,turn=a.angle||0) {
  if(Math.abs(z)>a.r+.12||Math.abs(a.x-x)>a.r+.185||Math.abs(a.y-y)>a.r+.1)return false
  const c=Math.cos(turn),s=Math.sin(turn)
  for(const [u,v,radius] of shapes[a.kind||'rock']){
    const dx=Math.abs(a.x-x+a.r*(u*c-v*s)),dy=a.y-y+a.r*(u*s+v*c),r=a.r*radius
    if(dx*dx+dy*dy+z*z <= (r+.063)**2 ||
       Math.max(0,dx-.143)**2+dy*dy+(z-.044)**2 <= (r+.022)**2)return true
  }
  return false
}
export function crosses(a,time,x0,y0,x1,y1) {
  const to=zAt(a,time)
  if(to < -a.r-.1)return false
  const from=zAt(a,time-1)
  if(from>a.r+.12)return false
  // Do not let a narrow panel jump completely over the ship at high speed.
  const steps=Math.max(1,Math.ceil((to-from+Math.abs(x1-x0)+Math.abs(y1-y0))/.042))
  for(let i=0;i<=steps;i++){
    const t=i/steps
    if(contact(a,x0+(x1-x0)*t,y0+(y1-y0)*t,from+(to-from)*t,spinAt(a,time-1+t)))return true
  }
  return false
}
export function step(f,key) {
  if(f.dead)return
  f.tick++;f.time++
  const t=duration(f.sector)
  if(f.time>=t+WARP){
    f.sector++;f.time=0;f.next=13;f.wave=0;f.x=f.y=f.vx=f.vy=0
    return
  }
  if(f.time>=t){
    f.obstacles.length=0
    f.x*=.93;f.y*=.93;f.vx=f.vy=0
    return
  }
  const oldX=f.x,oldY=f.y
  const x=(key&15)-7,y=(key>>4)-7
  const speed=1.74/(Math.max(7,Math.sqrt(x*x+y*y))*HZ)
  f.vx+=(x*speed-f.vx)*.41
  f.vy+=(y*speed-f.vy)*.41
  f.x=clamp(f.x+f.vx,-1,1)
  f.y=clamp(f.y+f.vy,-.93,.93)
  if(f.time===f.next)wave(f)
  for(let i=f.obstacles.length-1;i>=0;i--){
    const a=f.obstacles[i]
    if(zAt(a,f.time)>4.2)f.obstacles.splice(i,1)
    else if(Math.abs(a.at-f.time)<8 && crosses(a,f.time,oldX,oldY,f.x,f.y)){
      f.dead=true
      break
    }
  }
}
export function replay(seed,commands,sector=0,pass=false) {
  const f=createFlight(seed,sector)
  for(const c of commands){
    if(f.dead||f.sector!==sector||(c&15)>14||c>239||c<0||!Number.isInteger(c))return null
    step(f,c)
  }
  return (pass?f.sector===sector+1:f.dead)?f:null
}
