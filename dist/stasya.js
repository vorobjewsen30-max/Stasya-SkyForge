// Browser I/O for the native SkyForge model.
import {Стася} from './simulation.js'
import {clamp} from './coat.js'
export class Puppy extends Стася{
  constructor(sounds){super();this.sounds=sounds}
  name(){return this.состояние()}
  pat(hit,dist,pressure,brush,tap,screen,heart){
    const was=this.нюх
    const n=this.гладить(hit.zone,hit.x,dist,pressure,brush,tap)
    if(this.нюх!==was)this.sounds.sniff()
    if(n)heart(screen.x,screen.y,n)
    if(tap||dist>.35)this.sounds.rub(tap?.34:dist*.062,clamp((hit.x-785)/640,-.86,.86),brush)
  }
  eat(){
    if(!this.угостить())return false
    this.sounds.sniff()
    return true
  }
  step(dt,look){
    const pose=this.кадр(dt,look?.x??719,look?.y??320)
    if(this.хруст)this.sounds.crunch()
    if(this.выдох)this.sounds.sigh()
    return pose
  }
}
