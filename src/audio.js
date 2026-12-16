// Sound is synthesized after an explicit gesture. No media or tracker requests.
export function audioBus(){
  let ctx,master,engine,filter,noise,enabled=false
  function enable(v) {
    if(!ctx && v) {
      ctx=new AudioContext()
      master=ctx.createGain()
      master.connect(ctx.destination)
      noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
      const data=noise.getChannelData(0)
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
      const src=ctx.createBufferSource()
      src.buffer=noise;src.loop=true
      filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=150
      engine=ctx.createGain();engine.gain.value=0
      src.connect(filter).connect(engine).connect(master);src.start()
    }
    enabled=v
    if(ctx){
      if(v)ctx.resume().catch(()=>{})
      master.gain.setTargetAtTime(v?.44:0,ctx.currentTime,.015)
    }
  }
  function tone(a,b,d,v,delay=0,noisy=false) {
    if(!enabled)return
    const start=ctx.currentTime+delay,g=ctx.createGain()
    const s=noisy?ctx.createBufferSource():ctx.createOscillator()
    const f=ctx.createBiquadFilter()
    if(noisy){s.buffer=noise;s.loop=true;s.connect(f).connect(g)}
    else s.connect(g)
    const pitch=noisy?f.frequency:s.frequency
    pitch.setValueAtTime(a,start)
    pitch.exponentialRampToValueAtTime(b,start+d)
    g.gain.setValueAtTime(.0001,start)
    g.gain.exponentialRampToValueAtTime(v,start+.025)
    g.gain.exponentialRampToValueAtTime(.0001,start+d)
    g.connect(master)
    s.start(start);s.stop(start+d+.02)
  }
  return {
    enable,
    tap(){tone(540,800,.23,.18);tone(870,900,.26,.1,.068)},
    launch(){tone(82,380,1.1,.28);tone(382,1850,1.7,.37,.04,true)},
    warp(){tone(70,1250,2.23,.32);tone(1340,140,1.1,.32,1.3);tone(300,8400,2.26,1.25,.46,true);tone(1130,70,1.5,.4,1.43,true)},
    impact(){tone(160,28,.77,.74);tone(2860,45,1.34,.91,0,true)},
    engine(v){if(ctx){engine.gain.setTargetAtTime(v*.33,ctx.currentTime,.15);filter.frequency.setTargetAtTime(100+v*148,ctx.currentTime,.14)}}
  }
}
