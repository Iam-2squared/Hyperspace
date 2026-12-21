export function sfx(){
  let context,on=false,noise
  function tone(freq,to,duration,power,type='sine'){
    if(!on||!context)return
    const t=context.currentTime,amp=context.createGain()
    amp.gain.setValueAtTime(.0001,t)
    amp.gain.exponentialRampToValueAtTime(power,t+.009)
    amp.gain.exponentialRampToValueAtTime(.0001,t+duration)
    amp.connect(context.destination)
    let voice
    if(type==='wind'){
      const f=context.createBiquadFilter()
      voice=context.createBufferSource();voice.buffer=noise
      f.type='bandpass';f.frequency.setValueAtTime(freq,t)
      f.frequency.exponentialRampToValueAtTime(to,t+duration)
      voice.connect(f);f.connect(amp)
    }else{
      voice=context.createOscillator();voice.type=type
      voice.frequency.setValueAtTime(freq,t);voice.frequency.exponentialRampToValueAtTime(to,t+duration)
      voice.connect(amp)
    }
    voice.start();voice.stop(t+duration)
  }
  function play(a,weapon){
    if(!on)return
    if(a==='attack'){
      if(weapon==='bow'){tone(720,135,.125,.115,'triangle');tone(5700,1400,.21,.2,'wind')}
      else if(weapon==='dual'||weapon==='star')tone(4800,590,.115,.23,'wind')
      else if(weapon==='staff'){tone(550,165,.22,.09,'triangle');tone(1900,250,.25,.25,'wind')}
      else if(weapon==='hammer'||weapon==='axe'){tone(1350,75,.24,.5,'wind');tone(141,41,.28,.23)}
      else if(weapon==='spear')tone(520,3400,.18,.33,'wind')
      else tone(2900,330,.165,.29,'wind')
    }
    if(a==='dash')tone(1900,90,.17,.55,'wind')
    if(a==='rush'){tone(5700,135,.24,.68,'wind');tone(1360,78,.31,.17,'triangle')}
    if(a==='drop')tone(900,120,.15,.31,'wind')
    if(a==='charge')tone(420,820,.16,.09,'triangle')
    if(a==='max'){tone(820,1240,.28,.09);tone(1240,1860,.22,.06)}
    if(a==='blast'){tone(4200,160,.49,.54,'wind');tone(315,55,.38,.2,'triangle')}
    if(a==='skill'){tone(3900,250,.43,.46,'wind');tone(weapon==='spear'?1280:880,360,.28,.08,'triangle')}
    if(a==='ultimate'){tone(150,39,.65,.4,'triangle');tone(5200,180,.7,.65,'wind')}
    if(a==='jump')tone(245,720,.23,.12)
    if(a==='double'){tone(480,1040,.18,.115);tone(1600,640,.2,.19,'wind')}
    if(a==='build'){tone(310,140,.115,.18,'triangle');tone(1150,490,.07,.11)}
    if(a==='chip')tone(215,90,.115,.25,'triangle')
    if(a==='break'){tone(142,47,.2,.32,'triangle');tone(3300,290,.25,.44,'wind')}
    if(a==='hit'){tone(170,55,.22,.34,'triangle');tone(7300,1400,.29,.37,'wind')}
    if(a==='tap')tone(630,740,.1,.1)
  }
  return {play,get on(){return on},toggle(){
    if(!context){
      const Ac=window.AudioContext||window.webkitAudioContext
      if(!Ac)return
      context=new Ac()
      noise=context.createBuffer(1,context.sampleRate,context.sampleRate)
      const data=noise.getChannelData(0)
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
    }
    context.resume().catch(()=>{})
    on=!on;play('tap')
  }}
}
