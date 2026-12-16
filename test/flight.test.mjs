import test from 'node:test'
import assert from 'node:assert/strict'
import { command,contact,createFlight,distance,duration,format,HZ,LIGHT,milestone,replay,step,WARP,ZERO } from '../src/flight.js'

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
test('each jump recentres the ship and clears incoming rocks',()=>{
  const f=createFlight(19)
  for(let s=0;s<12;s++){
    f.time=duration(s)-1
    f.x=.95;f.y=-.9;f.rocks.push({x:.95,y:-.9,at:duration(s),r:.4})
    const before=f.tick
    do{step(f,ZERO);assert.ok(!f.dead && !f.rocks.length)}while(f.sector===s)
    assert.equal(f.tick,before+WARP+1)
    assert.equal(f.x,0);assert.equal(f.y,0)
  }
})
