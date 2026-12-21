import {onMap,tileKey,nextHour} from '../src/terrain.js'

// The last build without an expiry was v3.5. Existing worlds get the
// first whole hour of the rollout, even if they sleep through that hour.
const LEGACY_END=Date.parse('2026-12-22T01:00:00+09:00')
const DEADLINE='terrainUntil'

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
    this.until=0
    if(this.storage)ctx.blockConcurrencyWhile(async()=>{
      const stored=await this.storage.list()
      for(const [key,value] of stored){
        if(key==='kills')this.scores=new Map(value)
        else if(key.startsWith('block:r:')){
          for(const [i,j,hp,owner] of value)if(onMap(i,j))this.set({i,j,hp},owner)
        }else if(key.startsWith('block:')&&onMap(value.i,value.j))this.set(value,null).old.push(key)
      }
      for(const g of this.groups.values())g.saved=this.encode(g)
      this.until=stored.get(DEADLINE)||0
      if(!this.until&&this.tiles.size){
        this.until=LEGACY_END
        if(this.until>Date.now())this.storage.put({[DEADLINE]:this.until})
      }
      // An overdue world is advanced before its first join, input or alarm.
      // Don't overwrite a firing alarm while restoring a sleeping room.
      if(this.until>Date.now()&&this.storage.getAlarm&&await this.storage.getAlarm()!==this.until)
        await this.storage.setAlarm(this.until)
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
  apply(changes,builder,t=Date.now()){
    for(const tile of changes){
      this.set(tile,builder)
      this.dirty(region(tile))
    }
    if(this.tiles.size&&!this.until){
      this.until=nextHour(t)
      this.storage?.setAlarm?.(this.until)
      this.dirty(DEADLINE)
    }
  }
  resetTerrain(){
    // Drop both saved region rows and pre-packing block rows. Discard
    // unflushed edits so a pending save cannot resurrect expired terrain.
    const remove=[DEADLINE]
    for(const [key,g] of this.groups){
      if(g.saved!=='[]')remove.push(key)
      remove.push(...g.old)
    }
    this.until=0
    this.tiles.clear();this.owners.clear();this.groups.clear()
    const scoresPending=this.changed.has('kills')
    this.changed.clear()
    if(scoresPending)this.changed.add('kills')
    this.flush()
    if(this.storage)for(let i=0;i<remove.length;i+=128)this.storage.delete(remove.slice(i,i+128))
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
      if(key===DEADLINE){if(this.tiles.size)put.push([key,this.until]);continue}
      const g=this.groups.get(key),data=this.encode(g)
      if(data!==g.saved){
        if(g.keys.size)put.push([key,JSON.parse(data)])
        else if(!g.old.length)remove.push(key)
        remove.push(...g.old)
        g.old=[];g.saved=data
      }
      if(!g.keys.size)this.groups.delete(key)
    }
    if(this.until&&!this.tiles.size){
      if(!this.changed.has(DEADLINE))remove.push(DEADLINE)
      this.until=0
      this.storage.deleteAlarm?.()
    }
    // Synchronous calls in one turn share the storage API's write transaction.
    for(let n=0;n<put.length;n+=128)this.storage.put(Object.fromEntries(put.slice(n,n+128)))
    for(let n=0;n<remove.length;n+=128)this.storage.delete(remove.slice(n,n+128))
    this.changed.clear()
  }
}
