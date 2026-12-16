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
export function createFlight(seed) {
  return {seed:seed>>>0, tick:0, sector:0, time:0, next:26+(seed>>>0)%29, wave:0,
    x:0,y:0,vx:0,vy:0, rocks:[], dead:false}
}
function wave(f) {
  const difficulty = Math.min(8,f.sector)
  const eta = 93 - 4*difficulty
  const end = duration(f.sector)
  const hit = f.time+eta
  if(hit > end-12) {f.next = end+1; return}
  const rng = random(f.seed ^ Math.imul(f.sector+1,0x211f7dd) ^ Math.imul(f.wave+1,0x493d9af))
  const add = (x,y,r,arrive) => f.rocks.push({x,y,r,at:arrive,key:(rng()*4294967296)>>>0})
  // Target the current location, not the future one. Keep large gaps and
  // stagger arrival so a wave can always be dodged in several directions.
  const r = .19 + rng()*.115
  const tx = f.x + (rng()-.5)*.16, ty = f.y + (rng()-.5)*.16
  add(tx,ty,r,hit)
  const n = 2 + Math.min(4,Math.floor((difficulty+f.time/end)*.85))
  for(let i=0; i<n; i++) {
    const x = (rng()-.5)*2.75, y = (rng()-.5)*2.48
    const rr = .12 + rng()*.21, at = Math.min(end-8,hit + Math.round((rng()-.45)*25))
    if (f.rocks.some(a=>Math.abs(a.at-at)<23 && (a.x-x)**2+(a.y-y)**2 < (a.r+rr+.32)**2)) continue
    add(x,y,rr,at)
  }
  f.next += Math.round(55 - difficulty*3.5 - (f.time/end)*8 + rng()*8)
  f.wave++
}
export function zAt(rock, time) {
  const t=(rock.at-time)/HZ
  return -t*(2.65+Math.max(0,t)*1.15)
}
// A narrow fuselage plus the swept wing. A slight inset matches the
// irregular edges of the polyhedra and avoids bounding-box corner hits.
export function contact(rock,x,y,z=0) {
  const dx=Math.abs(rock.x-x), dy=rock.y-y, r=rock.r*.94
  if(dx>r+.17 || Math.abs(dy)>r+.08) return false
  return dx*dx+dy*dy+z*z <= (r+.063)**2 ||
    Math.max(0,dx-.143)**2 + dy*dy + (z-.044)**2 <= (r+.022)**2
}
export function step(f,key) {
  if(f.dead) return
  f.tick++
  f.time++
  const t = duration(f.sector)
  if (f.time >= t+WARP) {
    f.sector++; f.x=f.y=0; f.time=0; f.next=20; f.wave=0
  }
  if(f.time>=t) {
    f.rocks.length=0
    f.x *= .93; f.y *= .93; f.vx=f.vy=0
    return
  }
  const x=(key&15)-7,y=(key>>4)-7
  const speed = 1.74 / (Math.max(7,Math.sqrt(x*x+y*y))*HZ)
  f.vx += (x*speed-f.vx)*.41
  f.vy += (y*speed-f.vy)*.41
  f.x = clamp(f.x+f.vx,-1,1)
  f.y = clamp(f.y+f.vy,-.93,.93)
  if(f.time===f.next) wave(f)
  for(let i=f.rocks.length-1;i>=0;i--){
    const a=f.rocks[i]
    if (a.at-f.time < -38) f.rocks.splice(i,1)
    else if (Math.abs(a.at-f.time) < 6 && contact(a,f.x,f.y,zAt(a,f.time))) {
      f.dead=true
      break
    }
  }
}
export function replay(seed,commands,sector=0,pass=false) {
  const f=createFlight(seed); f.sector=sector; if(sector) f.next=20
  for (const c of commands) {
    if(f.dead || f.sector!==sector || (c&15)>14 || c>239 || c<0 || !Number.isInteger(c)) return null
    step(f,c)
  }
  return (pass ? f.sector===sector+1 : f.dead) ? f : null
}
