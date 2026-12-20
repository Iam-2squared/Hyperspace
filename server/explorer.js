import {body, colors, validPose, constrain, dist, boost, spawn, plan, resolve, inRange} from '../src/universe.js'

export async function explore(db,player,cmd,reply,error) {
  const id=player.id,now=Date.now()
  const read=()=>db.prepare('SELECT revision,updated,state FROM explorers WHERE account=?').bind(id).first()
  let row=await read()
  if(!row){
    const initial=spawn(parseInt(id.slice(-6),16)%35)
    await db.prepare('INSERT OR IGNORE INTO explorers (account,updated,state) VALUES(?,?,?)')
      .bind(id,now,JSON.stringify(initial)).run()
    row=await read()
  }
  const snapshot=(record,status=200)=>reply({
    state:resolve(JSON.parse(record.state),now),revision:record.revision,now,
    ...(status===409?{error:'別の画面で更新された航行データを読み込みました。'}:{})
  },status)
  if(cmd.op==='open')return snapshot(row)
  if(cmd.revision!==row.revision)return snapshot(row,409)
  const state=resolve(JSON.parse(row.state),now)
  // No submitted identity, journal, route times or discovery data is trusted.
  if(cmd.op==='helm'){
    if(!validPose(cmd)||!body(cmd.target))return error('操縦データを確認できません。')
    if(dist(cmd.p,state.p)>boost*((now-row.updated)/1000+2))return snapshot(row,409)
    Object.assign(state,{p:constrain(cmd.p),yaw:cmd.yaw,pitch:cmd.pitch,target:cmd.target,route:null})
  }else if(cmd.op==='course'){
    if(!body(cmd.id))return error('目的地を選んでください。')
    state.target=cmd.id
    state.route=plan(state,cmd.id,now)
  }else if(cmd.op==='scan'){
    const w=body(cmd.id)
    if(!w || state.route || !inRange(state.p,w))return error('スキャン範囲まで接近してください。',422)
    state.book[w.id]??=now
    state.target=w.id
  }else if(cmd.op==='outfit'){
    if(typeof cmd.ship!=='string'||!cmd.ship.trim()||[...cmd.ship.trim()].length>18||
       !/^[\p{L}\p{N}\p{M} ._・ー-]+$/u.test(cmd.ship)||!Number.isInteger(cmd.color)||!colors[cmd.color])
      return error('船名は文字・数字・スペースなど18文字以内で入力してください。')
    state.ship=cmd.ship.trim()
    state.color=cmd.color
  }else return error('不明な操作です。')
  const update=await db.prepare('UPDATE explorers SET state=?,revision=revision+1,updated=? WHERE account=? AND revision=?')
    .bind(JSON.stringify(state),now,id,row.revision).run()
  if(!update.meta.changes)return snapshot(await read(),409)
  return reply({state,now,revision:row.revision+1})
}
