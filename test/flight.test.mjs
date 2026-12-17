import test from 'node:test'
import assert from 'node:assert/strict'
import { command,contact,createFlight,crosses,distance,duration,format,HZ,LIGHT,milestone,
  replay,speedAt,step,travelAt,WARP,ZERO,zAt } from '../src/flight.js'
import {perspective} from '../src/camera.js'

test('first hit ends the run and freezes the score',()=>{
  const f=createFlight(719),keys=[]
  for(let i=0;i<HZ*8 && !f.dead;i++){keys.push(ZERO);step(f,ZERO)}
  assert.ok(f.dead && f.tick>HZ*3)
  const km=distance(f)
  step(f,command(1,-1))
  assert.equal(km,distance(f))
  assert.equal(distance(replay(f.seed,keys)),km)
  assert.equal(replay(f.seed,keys.slice(1)),null)
  assert.equal(replay(f.seed,[...keys,ZERO]),null)
  assert.equal(replay(f.seed,[255,...keys]),null)
  assert.equal(replay(f.seed,keys,0,true),null)
})
test('radial controls travel in eight directions without a diagonal speed bonus',()=>{
  for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
    const f=createFlight(21)
    for(let i=0;i<19;i++)step(f,command(dx,dy))
    assert.equal(Math.sign(f.x),dx)
    assert.equal(Math.sign(f.y),dy)
    assert.ok(Math.hypot(f.vx,f.vy)<=1.74001/HZ)
    assert.ok(Math.abs(f.x)<=1 && Math.abs(f.y)<=.93)
  }
})
test('contact accounts for depth and wingtips',()=>{
  assert.equal(contact({x:.24,y:0,r:.13},0,0,.04),true)
  assert.equal(contact({x:0,y:0,r:.18},0,0,1),false)
  assert.equal(contact({x:.23,y:.24,r:.18},0,0,0),false)
})
test('distance is continuous and changes astronomical units at the exact boundaries',()=>{
  const labels=['km','光秒','光分','光時','光日','光日','光年']
  assert.equal(milestone(1),LIGHT)
  assert.equal(milestone(6),LIGHT*365.25*86400)
  for(let s=0; s<13; s++){
    let previous=milestone(s)
    if(s<7)assert.equal(format(previous)[1],labels[s])
    for(let t=1;t<=duration(s)+WARP;t++){
      const km=distance({sector:s,time:t})
      assert.ok(km>previous)
      previous=km
    }
    assert.equal(previous,milestone(s+1))
  }
})
test('each jump recentres the ship and clears all incoming hazards',()=>{
  const f=createFlight(19)
  for(let s=0;s<12;s++){
    f.time=duration(s)-1
    f.x=.95;f.y=-.9;f.obstacles.push({x:.95,y:-.9,at:duration(s),r:.4})
    const before=f.tick
    do{step(f,ZERO);assert.ok(!f.dead && !f.obstacles.length)}while(f.sector===s)
    assert.equal(f.tick,before+WARP+1)
    assert.equal(f.x,0);assert.equal(f.y,0)
  }
})

test('approach velocity increases through every leg and resumes at warp exit',()=>{
  assert.equal(speedAt(0,0),1)
  let previous=1
  for(let s=0;s<12;s++){
    const end=duration(s), a={sector:s,mark:travelAt(s,end)}
    let displacement=0
    for(let i=1;i<=end;i++){
      const delta=zAt(a,i)-zAt(a,i-1)
      const speed=speedAt(s,i)
      assert.ok(speed>previous && speed<3.4 && delta>displacement)
      previous=speed;displacement=delta
    }
    assert.equal(zAt(a,end),0)
    assert.equal(speedAt(s,end+WARP),previous)
    assert.equal(speedAt(s+1,0),previous)
    assert.equal(travelAt(s,end),travelAt(s+1,0))
  }
})

test('successive waves mix three kinds of debris and rock deterministically',()=>{
  const kinds=new Set(),a=createFlight(719,2),b=createFlight(719,2)
  for(let t=0;t<200;t++){
    const key=command(Math.cos(t*.07),Math.sin(t*.07))
    step(a,key);step(b,key)
    for(const body of a.obstacles)kinds.add(body.kind)
  }
  assert.deepEqual(a,b)
  assert.deepEqual([...kinds].sort(),['cargo','hull','rock','satellite'])
})
test('satellite panels rotate and swept collision covers both sides of a fast tick',()=>{
  const a={kind:'satellite',x:0,y:0,r:.30,angle:0,sector:9,at:60.5,mark:travelAt(9,60.5)}
  assert.equal(contact(a,0,.24),false)
  assert.equal(contact(a,0,.24,0,Math.PI/2),true)
  assert.equal(contact(a,.39,0,zAt(a,60)),false)
  assert.equal(contact(a,.39,0,zAt(a,61)),false)
  assert.equal(crosses(a,61,.39,0,.39,0),true)
  assert.equal(crosses(a,61,.39,.25,.39,.25),false)
})
test('camera switch follows the pilot without changing movement, speed or score',()=>{
  const f=createFlight(42)
  for(let i=0;i<20;i++)step(f,command(.5,-.2))
  const before=structuredClone(f)
  const eye=perspective(f,.5,.46,true),chase=perspective(f,.5,.46,false)
  assert.ok(eye.z<.1 && chase.z>3)
  assert.equal(eye.x,f.x)
  assert.ok(eye.roll<0)
  assert.equal(perspective(f,.5,.46,true,true).roll,0)
  assert.equal(chase.speed,eye.speed)
  assert.equal(chase.flow,eye.flow)
  assert.deepEqual(f,before)
})
