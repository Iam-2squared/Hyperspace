import {tileKey} from './terrain.js'

// The canvas owns only the building finger. The stick and action buttons
// continue to receive events for their own independent pointer IDs.
export function construction(field,view,room,enabled){
  let stroke=null
  function reset(){
    stroke=null
    view.hover()
  }
  const alive=()=>enabled()&&room.self(room.now())?.hp
  field.onpointerdown=e=>{
    if(stroke||(e.pointerType==='mouse'&&e.button!==0)||!alive())return
    const tile=view.point(e.clientX,e.clientY)
    if(!tile)return
    e.preventDefault()
    const x=e.clientX,y=e.clientY,now=performance.now(),occupied=room.occupied(tile)
    stroke={id:e.pointerId,tile,last:tile,x,y,sx:x,sy:y,since:now,next:now+100,
      occupied,drawing:false,queue:[],seen:new Set([tileKey(tile.i,tile.j)])}
    field.setPointerCapture(e.pointerId)
    view.hover(x,y,!occupied)
    // Lock the tap to the square under the finger at press time.
    // Wait until release before removing a square, in case this is a stroke.
    if(!occupied)room.tapTile(tile)
  }
  function sample(finish=false){
    const b=stroke
    if(!b)return
    if(!alive()){reset();return}
    const now=performance.now()
    if(!b.drawing&&now-b.since<130&&Math.hypot(b.x-b.sx,b.y-b.sy)<8)return
    const dest=view.point(b.x,b.y)
    if(dest&&b.last){
      const {i,j}=b.last,di=dest.i-i,dj=dest.j-j
      const steps=Math.max(Math.abs(di),Math.abs(dj))
      // Fill skipped squares during fast swipes and dashes, but never bridge
      // a large camera reset or an excursion outside the valid world.
      if(steps&&steps<=48){
        b.drawing=true
        for(let k=1;k<=steps;k++){
          const x=i+Math.round(di*k/steps),y=j+Math.round(dj*k/steps)
          const key=tileKey(x,y)
          if(b.seen.has(key))continue
          b.seen.add(key)
          b.queue.push({i:x,j:y})
        }
      }
    }else if(dest&&!b.seen.has(tileKey(dest.i,dest.j))){
      b.drawing=true;b.seen.add(tileKey(dest.i,dest.j));b.queue.push(dest)
    }
    b.last=dest
    view.hover(b.x,b.y,b.drawing||!b.occupied)
    // A stroke has no idle traffic. Fold neighboring cells into one input.
    // Bound the backlog even during a very fast scribble on a large screen.
    if(b.queue.length>48)b.queue.splice(0,b.queue.length-48)
    if(b.queue.length&&(finish||now>=b.next||(b.queue.length>=8&&now>=b.next-50))){
      room.paint(b.queue.splice(0,8))
      b.next=now+110
      if(finish)while(b.queue.length)room.paint(b.queue.splice(0,8))
    }
  }
  field.onpointermove=e=>{
    if(e.pointerId===stroke?.id){
      stroke.x=e.clientX;stroke.y=e.clientY
      sample()
    }else if(!stroke&&enabled()&&e.pointerType==='mouse')view.hover(e.clientX,e.clientY)
  }
  field.onpointerleave=()=>{if(!stroke)view.hover()}
  field.onpointercancel=field.onlostpointercapture=e=>{if(e.pointerId===stroke?.id)reset()}
  field.onpointerup=e=>{
    const b=stroke
    if(e.pointerId!==b?.id)return
    b.x=e.clientX;b.y=e.clientY
    sample(true)
    if(stroke&&b.occupied&&!b.drawing&&performance.now()-b.since<270&&Math.hypot(b.x-b.sx,b.y-b.sy)<8)
      room.tapTile(b.tile)
    reset()
  }
  // Sample again after camera motion, even without a pointermove event.
  return {frame:()=>sample(),reset}
}
