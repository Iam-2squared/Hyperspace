// A block is always two whole cells wide and high, anchored at its lower left.
export const CELL=32, BLOCK=2*CELL, DURABILITY=2, BODY=74, RADIUS=12
export const tileKey=(i,j)=>i+','+j
const col=x=>Math.floor(x/BLOCK)
const EPS=.000001
const has=(tiles,i,j)=>!!tiles?.has(tileKey(i,j))
export function touches(tile,p){
  const left=tile.i*BLOCK,bottom=tile.j*BLOCK
  return p.x+RADIUS>left+EPS&&p.x-RADIUS<left+BLOCK-EPS&&
    p.y+BODY>bottom+EPS&&p.y<bottom+BLOCK-EPS
}
export function inside(tiles,x,y){
  if(!tiles?.size)return false
  const lastX=col(x+RADIUS-EPS),lastY=col(y+BODY-EPS)
  for(let i=col(x-RADIUS+EPS);i<=lastX;i++)
    for(let j=col(y+EPS);j<=lastY;j++)if(has(tiles,i,j))return true
  return false
}
function rowHit(tiles,x,j){
  const a=col(x-RADIUS+EPS),b=col(x+RADIUS-EPS)
  return has(tiles,a,j)||(a!==b&&has(tiles,b,j))
}
function sideHit(tiles,i,y){
  const top=col(y+BODY-EPS)
  for(let j=col(y+EPS);j<=top;j++)if(has(tiles,i,j))return true
  return false
}
export function openGround(tiles,origin){
  if(!inside(tiles,origin,0))return origin
  for(let k=1; ;k++)for(const side of [1,-1]){
    const x=origin+k*side*CELL
    if(!inside(tiles,x,0))return x
  }
}
// Resolve horizontal motion first. The fixed upper step bound is smaller
// than a tile even at maximum dash or knockback speed. Y is positive up.
const fallLimit=1.64
export function integrate(p,to,tiles,dx,gravity){
  let x=p.x,y=Math.max(0,p.y),vy=p.vy||0,jumps=p.jumps||0
  let t=p.t,grounded=vy===0&&(y===0||
    (Math.abs(y/BLOCK-Math.round(y/BLOCK))<EPS&&rowHit(tiles,x,Math.round(y/BLOCK)-1)))
  const solid=!!tiles?.size
  const until=Math.max(p.mx?p.walkEnd:0,p.force?p.force.t+p.force.ms:0)
  while(t<to){
    if(grounded&&t>=until)break
    const end=solid?Math.min(t+8,to):to
    const dt=end-t,step=dx(p,t,end)
    if(step){
      x+=step
      if(solid){
        const side=step>0?1:-1,i=col(x+side*(RADIUS-EPS))
        if(sideHit(tiles,i,y))x=side>0?i*BLOCK-RADIUS:(i+1)*BLOCK+RADIUS
      }
    }
    if(grounded&&y===0){t=end;continue}
    if(grounded&&rowHit(tiles,x,Math.round(y/BLOCK)-1)){t=end;continue}
    grounded=false
    const accelerated=Math.min(dt,Math.max(0,(vy+fallLimit)/gravity))
    const nextY=y+vy*accelerated-gravity*accelerated*accelerated/2-fallLimit*(dt-accelerated)
    vy=Math.max(-fallLimit,vy-gravity*dt)
    if(nextY>y){
      const j=col(nextY+BODY+EPS)
      if(solid&&j*BLOCK>=y+BODY-EPS&&rowHit(tiles,x,j)){
        y=j*BLOCK-BODY;vy=0
      }else y=nextY
    }else{
      const j=col(nextY-EPS),top=(j+1)*BLOCK
      if(nextY<=EPS){y=0;vy=0;grounded=true}
      else if(solid&&top<=y+EPS&&rowHit(tiles,x,j)){
        y=top;vy=0;grounded=true
      }else y=nextY
    }
    if(grounded)jumps=0
    t=end
  }
  return {x,y,vy,grounded,jumps:grounded?0:Math.max(1,jumps)}
}
// Find the first solid square intersected by a level attack, including a
// block built while an arrow is already in flight.
export function firstBlock(tiles,x,y,face,reach){
  if(!tiles?.size)return null
  const j=col(y),last=col(x+face*reach)
  for(let i=col(x);face*(last-i)>=0;i+=face){
    const tile=tiles.get(tileKey(i,j))
    if(tile){
      const edge=(face>0?i:i+1)*BLOCK
      return {tile,gap:Math.max(0,face*(edge-x))}
    }
  }
  return null
}
export function closeBlocks(tiles,p,reach){
  const result=[],cy=p.y+39
  if(!tiles.size)return result
  for(let i=col(p.x-reach);i<=col(p.x+reach);i++){
    for(let j=Math.max(0,col(cy-reach));j<=col(cy+reach);j++){
      const tile=tiles.get(tileKey(i,j))
      if(tile&&Math.hypot((i+.5)*BLOCK-p.x,(j+.5)*BLOCK-cy)<=reach)result.push(tile)
    }
  }
  return result
}
