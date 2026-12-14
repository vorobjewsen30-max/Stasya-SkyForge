// Short grains of filtered noise for coat contact, breath and a crumbly biscuit.
export class Sounds{
  constructor(){this.volume=.65;this.muted=false;this.lastRub=0}
  start(){
    if(!this.ctx){
      const Context=window.AudioContext||window.webkitAudioContext
      if(!Context)return
      try{
        const c=this.ctx=new Context()
        this.master=c.createGain();this.master.gain.value=0;this.master.connect(c.destination)
        this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate)
        const a=this.noise.getChannelData(0)
        for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
        this.adjust()
      }catch{this.ctx=null;return}
    }
    if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{})
  }
  adjust(){
    if(this.ctx)this.master.gain.setTargetAtTime(this.muted?0:this.volume,this.ctx.currentTime,.027)
  }
  grain(delay,length,pitch,end,amplitude,attack=.014,q=1.1,pan=0){
    const c=this.ctx
    if(!c||this.muted||c.state!=='running')return
    const t=c.currentTime+delay,s=c.createBufferSource(),f=c.createBiquadFilter(),env=c.createGain()
    s.buffer=this.noise;f.type='bandpass'
    f.frequency.setValueAtTime(pitch,t);f.frequency.exponentialRampToValueAtTime(end,t+length);f.Q.value=q
    env.gain.setValueAtTime(.00001,t);env.gain.linearRampToValueAtTime(amplitude,t+attack)
    env.gain.exponentialRampToValueAtTime(.00005,t+length)
    s.connect(f);f.connect(env)
    if(c.createStereoPanner){
      const p=c.createStereoPanner();p.pan.value=pan;env.connect(p);p.connect(this.master)
    }else env.connect(this.master)
    s.start(t,Math.random()*.6);s.stop(t+length+.01)
  }
  rub(amount,x,brush){
    const c=this.ctx
    if(!c||c.currentTime-this.lastRub<.046)return
    this.lastRub=c.currentTime
    const v=Math.min(1,amount+.12),hz=(brush?550:330)+Math.random()*230
    this.grain(0,.255,hz,hz*.57,v*.15,.038,.82,x)
    this.grain(.013,.18,hz*4.2,hz*2.7,v*(brush?.051:.021),.021,.76,x)
    if(brush)for(let i=0;i<4;i++)this.grain(.012*i,.069,2400+Math.random()*800,730,v*.046,.003,1.4,x)
  }
  sniff(){
    for(let d of [0,.205]){
      this.grain(d,.24,600,1660,.115,.077,1.4)
      this.grain(d+.01,.185,1800,3900,.037,.04,1.6)
    }
  }
  sigh(){
    this.grain(0,1.05,450,190,.101,.21,1.65)
    this.grain(.14,.86,1400,480,.049,.18,1.2)
    this.grain(.092,.86,268,129,.059,.19,7)
  }
  crunch(){
    for(let delay of [0,.205,.415]){
      const v=.88-delay
      this.grain(delay,.2,570,190,.33*v,.004,.8)
      for(let i=0;i<9;i++){
        const f=900+Math.random()*4100
        this.grain(delay+Math.random()*.075,.053+Math.random()*.048,f,f*.49,.14*v,.001,1.05)
      }
    }
    this.grain(.69,.17,560,2240,.077,.035,.9)
    this.grain(.78,.15,1130,440,.115,.008,1.15)
  }
  click(){
    this.grain(0,.095,785,328,.16,.002,2.1)
    this.grain(.012,.06,2180,990,.046,.001)
  }
  shutter(){
    this.grain(0,.066,740,240,.29,.001,1)
    this.grain(.03,.085,4200,1770,.16,.002,1)
    this.grain(.085,.12,1180,370,.23,.002,1)
  }
}
