import {onMap,tileKey} from '../src/terrain.js'

// One storage row per 16 x 16 block region. Keep old block:i,j rows readable
// until a region's first change, then replace just that region atomically.
const region=b=>'block:r:'+tileKey(Math.floor(b.i/16),Math.floor(b.j/16))
export const SAVE_WINDOW=1000
export class RoomStore {
  constructor(ctx){
    this.tiles=new Map()
    this.owners=new Map()
    this.storage=ctx.storage
    this.groups=new Map()
    this.changed=new Set()
    this.scores=new Map()
    this.timer=null
    if(this.storage)ctx.blockConcurrencyWhile(async()=>{
      const stored=await this.storage.list()
      for(const [key,value] of stored){
        if(key==='kills')this.scores=new Map(value)
        else if(key.startsWith('block:r:')){
          for(const [i,j,hp,owner] of value)if(onMap(i,j))this.set({i,j,hp},owner)
        }else if(key.startsWith('block:')&&onMap(value.i,value.j))this.set(value,null).old.push(key)
      }
      for(const g of this.groups.values())g.saved=this.encode(g)
    })
  }
  encode(g){
    return JSON.stringify([...g.keys].sort().map(k=>{
      const {i,j,hp}=this.tiles.get(k)
      return [i,j,hp,this.owners.get(k)||null]
    }))
  }
  set(tile,owner){
    const {i,j,hp}=tile,k=tileKey(i,j),key=region(tile)
    let g=this.groups.get(key)
    if(!g){
      g={keys:new Set(),saved:'[]',old:[]}
      this.groups.set(key,g)
    }
    if(hp){
      this.tiles.set(k,{i,j,hp})
      if(owner)this.owners.set(k,owner)
      g.keys.add(k)
    }else{
      this.tiles.delete(k)
      this.owners.delete(k)
      g.keys.delete(k)
    }
    return g
  }
  apply(changes,builder){
    for(const tile of changes){
      this.set(tile,builder)
      this.dirty(region(tile))
    }
  }
  score(tag,kills){
    if(kills<=(this.scores.get(tag)||0))return
    this.scores.set(tag,kills)
    this.dirty('kills')
  }
  dirty(key){
    if(!this.storage)return
    this.changed.add(key)
    // Fixed window, never extended by more activity. No timer while idle.
    if(!this.timer)this.timer=setTimeout(()=>this.flush(),SAVE_WINDOW)
  }
  flush(){
    clearTimeout(this.timer);this.timer=null
    if(!this.changed.size)return
    const put=[],remove=[]
    for(const key of this.changed){
      if(key==='kills'){put.push([key,[...this.scores]]);continue}
      const g=this.groups.get(key),data=this.encode(g)
      if(data!==g.saved){
        if(g.keys.size)put.push([key,JSON.parse(data)])
        else if(!g.old.length)remove.push(key)
        remove.push(...g.old)
        g.old=[];g.saved=data
      }
      if(!g.keys.size)this.groups.delete(key)
    }
    // Synchronous calls in one turn share the storage API's write transaction.
    for(let n=0;n<put.length;n+=128)this.storage.put(Object.fromEntries(put.slice(n,n+128)))
    for(let n=0;n<remove.length;n+=128)this.storage.delete(remove.slice(n,n+128))
    this.changed.clear()
  }
}
