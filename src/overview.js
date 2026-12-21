import {CELL,EDGE,LIMIT} from './terrain.js'
import {clamp} from './battle.js'
const INK='#111317',YELLOW='#ffda25'
const $=id=>document.getElementById(id)
const human=p=>p.id!=='dummy'
export function standings(players){
  let rank=0,last=-1
  return [...players].filter(human).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'ja')||a.id.localeCompare(b.id))
    .map((p,i)=>{
      if(p.score!==last){rank=i+1;last=p.score}
      return {p,rank}
    })
}
function element(tag,txt){
  const node=document.createElement(tag)
  if(txt!=null)node.textContent=txt
  return node
}
function rows(el,players,me,ranked){
  const frag=document.createDocumentFragment()
  for(const {p,rank} of players){
    const item=element(ranked?'li':'div')
    if(p.id===me){item.className='mine';item.setAttribute('aria-current','true')}
    if(ranked)item.append(element('i',rank))
    const name=element('strong',p.name)
    name.title=p.name
    item.append(name,ranked?element('b',p.score):element('span','X '+Math.round(p.x/CELL)+'    Y '+Math.round(p.y/CELL)))
    frag.append(item)
  }
  el.replaceChildren(frag)
}

// Map, ranking and direction labels consume the existing world snapshot.
// No per-panel network requests and no second animation loop.
export function overview(){
  const terrain=element('canvas')
  terrain.width=2*LIMIT;terrain.height=LIMIT
  const ctx=terrain.getContext('2d')
  let dirty=true,next=0,rankHash='',posHash=''
  function draw(canvas,list,area,full){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const c=canvas.getContext('2d'),d=Math.min(2,devicePixelRatio)
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
    }
    c.setTransform(d,0,0,d,0,0)
    c.fillStyle='#fff';c.fillRect(0,0,w,h)
    const l=full?23:5,r=w-(full?18:5),u=full?10:5,b=h-(full?22:6)
    const x=v=>l+(.5+v/(2*EDGE))*(r-l)
    const y=v=>b-v/EDGE*(b-u)
    c.fillStyle='#f7f9fa';c.fillRect(l,u,r-l,b-u)
    for(let i=0;i<=12;i++){
      c.fillStyle=i===6?'#aab3bd':'#dce2e7'
      c.fillRect(l+(r-l)*i/12,u,1,b-u)
      if(i<=6){c.fillStyle='#dce2e7';c.fillRect(l,b-(b-u)*i/6,r-l,1)}
    }
    c.drawImage(terrain,l,u,r-l,b-u)
    c.strokeStyle='#616c76';c.lineWidth=1;c.strokeRect(l,u,r-l,b-u)
    if(full){
      c.fillStyle='#525b65';c.textAlign='center';c.font='bold 10px system-ui'
      for(const i of [-300,-150,0,150,300])c.fillText(i>0?'+'+i:String(i),x(i*CELL),b+16)
      for(const i of [0,150,300])c.fillText(String(i),10,y(i*CELL)+3)
    }
    if(area){
      const left=x(clamp(area.left,-EDGE,EDGE)),right=x(clamp(area.right,-EDGE,EDGE))
      const top=y(clamp(area.top,0,EDGE)),bottom=y(clamp(area.bottom,0,EDGE))
      c.fillStyle='#ffda2540';c.fillRect(left,top,right-left,bottom-top)
      c.strokeStyle='#cd9700';c.lineWidth=1.4;c.strokeRect(left,top,right-left,bottom-top)
    }
    const markers=list.map((p,i)=>({p,self:i===0,x:x(p.x),y:y(p.y)}))
    if(full){
      const claimed=[]
      c.font='bold 11px system-ui';c.textAlign='center';c.textBaseline='middle'
      for(const m of markers){
        const width=Math.min(100,c.measureText(m.p.name).width+12)
        const px=clamp(m.x,l+width/2,r-width/2)
        for(let i=0;i<12;i++){
          const py=m.y+(i%2?1:-1)*(19+Math.floor(i/2)*19)
          if(py-8<u||py+8>b||claimed.some(v=>Math.abs(v.py-py)<18&&Math.abs(v.px-px)<(width+v.width)/2+4))continue
          claimed.push({px,py,width});Object.assign(m,{px,py,width})
          c.strokeStyle='#88929c';c.lineWidth=1;c.beginPath();c.moveTo(m.x,m.y);c.lineTo(px,py);c.stroke()
          break
        }
      }
      for(const m of markers)if(m.width){
        c.fillStyle=m.self?YELLOW:INK;c.beginPath();c.roundRect(m.px-m.width/2,m.py-8,m.width,16,5);c.fill()
        c.fillStyle=m.self?INK:'#fff';c.fillText(m.p.name,m.px,m.py,m.width-8)
      }
    }
    // Keep close opponents visible on the thumbnail. Their unshifted
    // coordinates and name labels remain available on the expanded view.
    if(!full){
      const occupied=[markers[0]]
      for(const m of markers.slice(1)){
        const sign=m.x<markers[0].x?-1:1
        for(const [dx,dy] of [[0,0],[7*sign,0],[0,-7],[-7*sign,0],[7*sign,-7],[-7*sign,-7],[0,7]]){
          const nx=clamp(m.x+dx,l,r),ny=clamp(m.y+dy,u,b)
          if(occupied.some(a=>Math.hypot(nx-a.x,ny-a.y)<6.5))continue
          if(dx||dy){
            c.beginPath();c.strokeStyle=INK;c.lineWidth=1;c.moveTo(m.x,m.y);c.lineTo(nx,ny);c.stroke()
          }
          m.x=nx;m.y=ny;occupied.push(m);break
        }
      }
    }
    for(const m of markers.reverse()){
      c.save()
      if(!m.p.hp)c.globalAlpha=.38
      c.beginPath();c.arc(m.x,m.y,m.self?(full?5.5:3.8):(full?4:2.8),0,Math.PI*2)
      c.fillStyle=m.self?YELLOW:INK;c.fill();c.strokeStyle=m.self?INK:'#fff';c.lineWidth=m.self?1.5:1;c.stroke()
      c.restore()
    }
  }
  return {
    refresh(){dirty=true;next=0},
    ranks(room){
      const self=room.players.get(room.me)
      if(!self)return
      const n=String(self.score)
      if($('myKills').textContent!==n)$('myKills').textContent=n
      if($('ranking').hidden||!$('menu').open)return
      const data=standings(room.players.values())
      const hash=JSON.stringify(data.map(({p})=>[p.id,p.name,p.score,room.me]))
      if(hash===rankHash)return
      rankHash=hash
      rows($('rankList'),data,room.me,true)
    },
    update(list,tiles,area,time){
      if(time<next)return
      next=time+100
      if(dirty){
        ctx.clearRect(0,0,terrain.width,terrain.height)
        ctx.fillStyle='#747e88'
        for(const b of tiles.values())ctx.fillRect(LIMIT+2*b.i,LIMIT-2*(b.j+1),2,2)
        dirty=false
      }
      const players=list.filter(human)
      draw($('mini'),players,area,false)
      if(!$('menu').open||$('atlas').hidden)return
      draw($('fullMap'),players,area,true)
      const hash=JSON.stringify(players.map(p=>[p.id,p.name,Math.round(p.x/CELL),Math.round(p.y/CELL)]))
      if(hash!==posHash){
        posHash=hash
        rows($('positions'),players.map(p=>({p})),players[0].id,false)
      }
    }
  }
}

// Project each unseen player's direction onto the unobstructed screen edge.
export function edgeNames(list,ox,oy,zoom,w,h,header){
  const me=list[0],tags=[],edges={left:[],right:[],top:[],bottom:[]}
  const x0=ox+me.x*zoom,y0=oy-(me.y+36)*zoom
  const top=header+15,bottom=Math.max(top+27,h-(w>=h?64:87))
  const tagWidth=w<480?92:112
  for(const p of list){
    if(p===me||!human(p))continue
    const x=ox+p.x*zoom,y=oy-(p.y+36)*zoom
    if(x>=0&&x<=w&&y>=0&&y<=h)continue
    const dx=x-x0,dy=y-y0
    const tx=dx?(dx>0?w-x0:-x0)/dx:Infinity
    const ty=dy?(dy>0?h-y0:-y0)/dy:Infinity
    const side=tx<ty,edge=side?(dx<0?'left':'right'):(dy<0?'top':'bottom')
    edges[edge].push({p,edge,angle:Math.atan2(dy,dx),target:side?y0+tx*dy:x0+ty*dx})
  }
  for(const [edge,group] of Object.entries(edges)){
    if(!group.length)continue
    const side=edge==='left'||edge==='right'
    const min=side?top+(edges.top.length?29:0):tagWidth/2+5
    const max=side?Math.max(min,(w>h?Math.min(h*.53,h-160):h*.60)-6):w-min
    const gap=side?26:tagWidth+5,slots=Math.max(1,Math.floor((max-min)/gap)+1)
    group.sort((a,b)=>a.target-b.target||a.p.id.localeCompare(b.p.id))
    for(let i=0;i<group.length;i+=slots){
      const row=group.slice(i,i+slots),lane=i/slots
      let previous=min-gap
      row.forEach((item,index)=>{
        const at=clamp(item.target,previous+gap,max-gap*(row.length-index-1))
        previous=at
        const offset=6+tagWidth/2+lane*(tagWidth+5)
        const x=side?(edge==='left'?offset:w-offset):at
        const y=side?at:edge==='top'?top+lane*26:bottom-lane*26
        tags.push({...item,x,y,width:tagWidth})
      })
    }
  }
  return tags
}
