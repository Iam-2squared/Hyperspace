import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// All pieces fit the same unit silhouette as the rotating collision shapes.
// Each finished object has a single material/draw call, including its markings.
export function salvageMeshes(simple=false) {
  const ink=0x192135,iron=0x47536a,alloy=0xbdc9cf,white=0xf3f0df
  const orange=0xff5019,gold=0xffae31,blue=0x193e94,grid=0x648dda
  const parts=[]
  function add(geo,tint,x,y,z,rx=0,ry=0,rz=0){
    const g=geo.index?geo.toNonIndexed():geo
    g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z)
    g.deleteAttribute('uv')
    const col=new T.Color(tint),a=new Float32Array(g.attributes.position.count*3)
    for(let i=0;i<a.length;i+=3)col.toArray(a,i)
    g.setAttribute('color',new T.BufferAttribute(a,3))
    parts.push(g)
  }
  function box(color,x,y,z,w,h,d,roll=0){
    add(new T.BoxGeometry(w,h,d),color,x,y,z,0,0,roll)
  }
  function tube(color,x,y,z,r,length,front=false,sides=10){
    add(new T.CylinderGeometry(r,r,length,simple?6:sides),color,x,y,z,front?Math.PI/2:0,0,front?0:Math.PI/2)
  }
  function finish(){
    const geometry=mergeGeometries(parts)
    parts.splice(0).forEach(g=>g.dispose())
    geometry.computeBoundingSphere()
    return geometry
  }

  // An abandoned relay satellite with foil insulation and split solar arrays.
  box(gold,0,0,0,.48,.58,.46)
  tube(iron,0,0,0,.061,1.04)
  tube(white,0,0,.26,.172,.11,true)
  tube(ink,0,0,.32,.124,.05,true)
  tube(new T.Color(1.8,.145,.012),0,0,.355,.052,.04,true)
  for(const s of [-1,1]){
    box(ink,0,.27*s,0,.51,.064,.505)
    box(alloy,.234*s,0,.225,.043,.57,.068)
    box(alloy,.661*s,0,0,.668,.403,.059)
    box(blue,.661*s,0,.018,.631,.367,.049)
    for(let i=-2;i<=2;i++) box(grid,s*(.66+i*.104),0,.043,.009,.37,.01)
    for(const v of [-1,1])box(grid,.66*s,v*.061,.045,.64,.008,.01)
    box(white,.666*s,0,.051,.022,.394,.024)
    if(!simple)for(let i=0;i<4;i++)box(ink,.16*s,.09*i-.144,.232,.041,.039,.028)
  }
  box(alloy,-.12,.406,0,.027,.254,.026)
  box(orange,-.12,.535,0,.062,.06,.056)
  const satellite=finish()

  // High-visibility, reinforced orange cargo module.
  box(ink,0,0,0,1.566,1.09,.96)
  box(orange,0,0,0,1.596,.94,1.006)
  for(const s of [-1,1]){
    box(white,.6*s,0,0,.14,1.12,1.065)
    box(iron,.77*s,0,0,.082,1.155,1.08)
    box(alloy,0,.506*s,.485,1.504,.052,.107)
    box(iron,0,.54*s,0,1.6,.089,1.09)
    if(!simple)for(let j=0;j<4;j++){
      box(0xb3300b,(.15+j*.103)*s,0,.50,.028,.80,.038)
      box(gold,.67*s,.20*j-.3,.565,.09,.07,.04)
    }
  }
  box(ink,0,0,.525,.59,.455,.097)
  box(white,0,0,.578,.49,.349,.038)
  for(let i=-1;i<=1;i++)box(ink,.119*i,0,.61,.068,.273,.036,-.39)
  const cargo=finish()

  // Severed drive housing with white ceramic cladding, heat sink and open end.
  tube(iron,-.08,.04,0,.404,1.45)
  tube(white,.225,.04,0,.48,.813)
  tube(orange,.411,.04,0,.493,.164)
  tube(ink,-.53,.04,0,.358,.65)
  for(let i=0;i<5;i++)tube(i===1?orange:alloy,-.76+.109*i,.04,0,.423,.043)
  tube(ink,.707,.04,0,.371,.213)
  tube(iron,.831,.04,0,.278,.091)
  box(white,.17,-.358,0,.626,.368,.30,-.27)
  box(orange,.249,-.53,0,.385,.088,.308,-.27)
  box(iron,.004,.48,0,.127,.353,.167,.5)
  box(ink,.133,.042,.48,.278,.399,.048)
  if(!simple)for(let i=0;i<5;i++)box(alloy,.13,.189-i*.075,.514,.211,.032,.024)
  for(let i=0;i<3;i++)box(gold,-.8,.15*i-.098,.285,.36,.024,.045,.50-i*.29)
  const hull=finish()
  return {satellite,cargo,hull}
}

export function orientation(a,time){
  const tilt=a.kind==='satellite'?.33:.55
  return {pitch:tilt*Math.sin(a.key%47+time*1.23),
    yaw:tilt*Math.cos(a.key%63+time*.88)}
}
