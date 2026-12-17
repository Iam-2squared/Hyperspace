import {clamp,duration,speedAt,travelAt,WARP} from './flight.js'

// Both renderers use this frustum. The pilot's eye tracks the hull itself,
// while the external camera follows a fraction of its lateral displacement.
export function perspective(f,sub,aspect,pilot,reduced=false){
  const time=f.time+sub,sector=f.sector
  const wp=clamp((time-duration(sector))/WARP,0,1)
  const warp=Math.sin(wp*Math.PI)**1.25
  const speed=speedAt(sector,time)
  const flow=travelAt(sector,time)
  const swell=reduced?1:1+.049*(speed-1)+warp*.34
  const portrait=aspect<.94
  if(pilot){
    const lens=Math.max(.592,.49/aspect)*swell
    return {time,wp,warp,speed,flow,lens,
      x:f.x,y:f.y+.023,z:.052,center:portrait?.437:.465,
      roll:reduced?0:-f.vx*1.52}
  }
  const half=Math.max(1.65,1.34/aspect)*swell
  return {time,wp,warp,speed,flow,lens:half/3.35,
    x:f.x*.19,y:f.y*.20+.41,z:3.35,center:(portrait?.4475:.5325)-.205/half,roll:0}
}
export function warningFor(el,x,y,diameter){
  el.style.cssText='left:'+x+'px;top:'+y+'px;width:'+Math.max(26,diameter*1.34)+'px'
  el.hidden=false
}
