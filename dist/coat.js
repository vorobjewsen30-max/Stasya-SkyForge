import {прядь,распрямить,блеск,область} from './simulation.js'
// Rest pose coordinates are in the calibrated camera plane. Positive z faces the viewer.
export const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n))
export const mix=(a,b,t)=>a+(b-a)*t
export const ease=x=>{x=clamp(x);return x*x*(3-2*x)}
export function surface(w,h,read=false){
  const c=document.createElement('canvas')
  c.width=w;c.height=h
  return c.getContext('2d',{willReadFrequently:read})
}
export const W=1672,H=941
export const headOutline=new Path2D('M469 321 Q488 268 597 200 Q608 164 640 174 Q687 159 734 171 C782 185 798 176 838 207 L868 225 Q888 223 899 241 Q904 258 927 277 L969 342 L980 367 L988 395 L979 404 C969 423 967 484 923 519 C899 538 872 543 846 517 Q820 487 826 433 L829 406 Q802 436 783 443 Q771 466 735 477 Q714 491 673 483 C625 474 616 457 612 422 L605 428 C577 499 533 504 501 466 Q476 440 476 362 L474 342Z')
export const torsoOutline=new Path2D('M606 409 Q608 453 600 491 Q573 543 582 629 Q566 679 595 706 Q563 729 562 767 Q566 788 626 785 C671 785 707 779 703 733 L691 704 Q736 689 802 714 C782 727 752 760 761 771 Q765 803 842 802 Q921 807 933 720 L975 702 L1050 694 C1103 660 1186 656 1233 634 Q1275 625 1358 635 L1525 636 Q1526 541 1413 462 C1343 406 1159 395 1038 426 L988 435 L963 436 Q871 340 696 335Z')
const tonguePath=new Path2D('M650 455 C674 454 667 398 691 402 C711 401 725 421 722 464 Q720 470 713 466 Q700 477 687 470 Q676 472 662 459 Q654 462 650 455Z')
function mask(w,h,x,y,shape,blur){
  let a=surface(w,h)
  a.translate(-x,-y);a.fillStyle='white';a.filter='blur('+blur+'px)';a.fill(shape);a.filter='none'
  return a.canvas
}
function alphaClip(ctx,alpha){
  ctx.globalCompositeOperation='destination-in';ctx.drawImage(alpha,0,0);ctx.globalCompositeOperation='source-over'
}
function softPatch(ctx,src,x,y,rx,ry){
  ctx.save()
  const tint=surface(rx*2,ry*2)
  tint.drawImage(src,580-x+rx,200-y+ry)
  const g=tint.createRadialGradient(rx,ry,rx*.63,rx,ry,rx)
  g.addColorStop(0,'white');g.addColorStop(1,'#fff0')
  tint.globalCompositeOperation='destination-in';tint.fillStyle=g;tint.fillRect(0,0,rx*2,ry*2)
  ctx.drawImage(tint.canvas,x-rx,y-ry);ctx.restore()
}
export class Textures{
  constructor(img){
    this.img=img
    const base=surface(W,H)
    base.drawImage(img.stasya,0,0)
    // Only the moving silhouettes expose the clean plate. The contact shadows stay put.
    const empty=surface(W,H)
    empty.drawImage(img.room,0,0)
    let cut=surface(W,H)
    cut.fillStyle=cut.strokeStyle='#fff';cut.lineWidth=24;cut.filter='blur(4px)'
    for(const shape of [headOutline,torsoOutline]){cut.fill(shape);cut.stroke(shape)}
    cut.filter='none'
    let fade=cut.createLinearGradient(0,565,0,620)
    fade.addColorStop(0,'white');fade.addColorStop(1,'#fff0')
    cut.globalCompositeOperation='destination-in';cut.fillStyle=fade;cut.fillRect(0,0,W,H)
    alphaClip(empty,cut.canvas)
    base.drawImage(empty.canvas,0,0)
    this.bg=base.canvas
    this.parts=[this.layer(540,320,1016,504,torsoOutline,false),this.layer(440,140,568,416,headOutline,true)]
    const overlay=surface(264,284)
    overlay.translate(-590,-210)
    softPatch(overlay,img.eyelids,646,274,53,53)
    softPatch(overlay,img.eyelids,803,306,51,51)
    this.closed=overlay.canvas
    let l=surface(96,90)
    l.drawImage(img.lick,0,0);alphaClip(l,mask(96,90,638,390,tonguePath,.7))
    this.lick=l.canvas
    this.plate=surface(264,284,true)
    this.faceKey=''
  }
  layer(x,y,w,h,shape,head){
    const c=surface(w,h,true)
    c.translate(-x,-y)
    c.drawImage(this.img.stasya,0,0)
    if(!head){
      // Texture the occluded neck and shoulder from the same column of
      // chest fur, with gradual falloff in the shadow of the skull and ears.
      const contour=[[580,430],[604,430],[610,440],[623,453],[641,463],[656,475],
        [672,481],[690,484],[707,483],[728,479],[746,474],[763,465],[785,441],
        [804,416],[817,421],[824,458],[831,488],[843,512],[860,528],[876,534],
        [894,534],[910,529],[924,521],[937,506],[947,491],[955,474],[962,452],
        [969,431],[984,409],[1000,401]]
      const patch=c.getImageData(0,0,w,h),src=patch.data.slice()
      for(let j=1;j<contour.length;j++){
        const [u,v]=contour[j-1],[u1,v1]=contour[j]
        for(let a=u;a<u1;a++){
          const edge=mix(v,v1,(a-u)/(u1-u)),ear=a>810
          for(let b=y;b<edge+16;b++){
            const offset=edge-b
            const amount=ease((offset+15)/12)
            const ix=a+(a>910?Math.min(18,Math.max(4,(a-905)*.22)):0)
            const iy=edge+12+(.55*Math.abs(offset+5))+Math.sin(a*.91)*.9
            const q=4*(Math.round(ix-x)+w*Math.round(iy-y)),r=4*(a-x+w*(b-y))
            const shade=mix(1,ear?.23:.58,ease((offset+12)/35))*mix(1,.17,ease((offset-21)/54))
            for(let f=0;f<3;f++)patch.data[r+f]=mix(src[r+f],src[q+f]*shade,amount)
          }
        }
      }
      c.putImageData(patch,0,0)
    }
    c.resetTransform()
    alphaClip(c,mask(w,h,x,y,shape,head?1.28:1.55))
    return {x,y,w,h,c,texels:c.getImageData(0,0,w,h).data}
  }
  // An aperture traveling across the eye reveals the eyelids. A separate glint
  // on the cornea stays in place as the iris tracks the hand.
  face(p){
    let b=Math.round(p.blink*24)/24,lick=Math.round(p.lick*28)/28
    let gx=Math.round(p.gazeX*4)/4,gy=Math.round(p.gazeY*4)/4
    let key=[b,lick,gx,gy].join(':')
    if(key===this.faceKey)return false
    this.faceKey=key
    const c=this.plate
    c.save();c.translate(-590,-210);c.drawImage(this.img.stasya,0,0)
    for(const [x,y,a] of [[646,273,.20],[803,306,.16]]){
      if((gx||gy)&&b<.9){
        c.save();c.beginPath();c.ellipse(x,y,18.7,16.3,a,0,Math.PI*2);c.clip()
        c.drawImage(this.img.stasya,x-22,y-20,44,40,x-23.6+gx,y-21.4+gy,47.2,42.8)
        c.restore()
      }
      if(b>.001){
        c.save()
        if(b<.98){
          c.translate(x,y);c.rotate(a)
          const open=1-b,low=11+9*open,top=11-35*open
          c.beginPath();c.rect(-59,-56,118,112)
          c.moveTo(-26,6);c.bezierCurveTo(-22,top-5,17,top-8,26,6)
          c.bezierCurveTo(10,low+4,-13,low+6,-26,6);c.closePath()
          c.clip('evenodd');c.rotate(-a);c.translate(-x,-y)
        }else{
          c.beginPath();c.rect(x-55,y-54,110,108);c.clip()
        }
        c.globalAlpha=Math.min(1,b*3.1)
        c.drawImage(this.closed,590,210);c.restore()
      }
    }
    if(lick>.01){
      c.save()
      c.translate(686,470);c.rotate((1-lick)*.32)
      c.scale(.65+.35*lick,lick)
      c.shadowColor='#210900b0';c.shadowBlur=4;c.shadowOffsetY=3
      c.drawImage(this.lick,-48,-80);c.restore()
    }
    c.restore()
    const head=this.parts[1]
    head.c.drawImage(c.canvas,14,2,248,142,604-head.x,212-head.y,248,142)
    head.c.drawImage(c.canvas,49,179,93,87,639-head.x,389-head.y,93,87)
    return true
  }
}
// The skull, muzzle, ears and ribcage are intersecting ellipsoids. Flatten
// at the blend seams so the normal field remains continuous during motion.
const sq=n=>n*n
const bell=(x,y,ox,oy,rx,ry)=>Math.exp(-sq((x-ox)/rx)-sq((y-oy)/ry))
const dome=(x,y,ox,oy,rx,ry)=>Math.sqrt(Math.max(0,1-sq((x-ox)/rx)-sq((y-oy)/ry)))
function depth(x,y,head){
  if(head){
    const skull=115*dome(x,y,723,322,166,185)
    const muzzle=140*bell(x,y,690,412,94,105)
    const bridge=28*bell(x,y,717,339,52,84)
    const nose=34*bell(x,y,688,419,43,37)
    const ears=34*dome(x,y,540,350,85,157)+39*dome(x,y,905,381,99,172)
    return skull+muzzle+bridge+nose+ears
  }
  return 86*dome(x,y,820,563,281,223)+63*dome(x,y,1151,549,253,152)+56*dome(x,y,1355,545,195,152)+89*bell(x,y,746,761,209,111)
}
function follicle(x,y,head){
  let angle,len,coat=1
  if(head){
    angle=Math.atan2(310-y,(x-722)*.7+12)
    len=7
    if(x<601||x>850){angle=x<600?1.92:1.27;len=10}
    else if(y>326){angle=1.41-.8*Math.tanh((x-698)/51);len=4.8}
    else if(y<240){angle=-1.52+.58*Math.tanh((x-721)/60)}
    else angle=1.63-.48*Math.tanh((x-724)/82)
    coat=1-Math.max(bell(x,y,646,273,31,26),bell(x,y,803,306,31,26),bell(x,y,686,421,49,40))*1.94
  }else{
    angle=1.35-1.08*ease((x-725)/320)+.17*Math.sin(y*.048+x*.018)
    len=11
    if(y>610&&x<1020){angle=x>768?2.36:1.73;len=7}
  }
  return [angle+.13*Math.sin(.07*x+.025*y),len,clamp(coat)]
}
const STRIDE=8
export class Skin{
  constructor(tex,head){
    this.tex=tex;this.head=head
    let step=this.step=head?4:8
    let cols=this.cols=tex.w/step+1,rows=this.rows=tex.h/step+1,n=cols*rows
    this.rest=new Float32Array(n*STRIDE)
    this.v=new Float32Array(n*STRIDE)
    this.hair=new Float32Array(n*6)
    this.springs=new Float32Array(n*7)
    this.awake=new Set()
    this.planted=new Uint8Array(n)
    let indices=[]
    for(let i=0;i<n;i++){
      const u=(i%cols)*step,v=Math.floor(i/cols)*step
      const x=u+tex.x,y=v+tex.y,j=STRIDE*i
      const z=depth(x,y,head),ear=head?(1-ease((x-571)/51)+ease((x-815)/59))*ease((y-211)/251):0
      const breath=head?0:ease((y-349)/100)*(1-ease((y-536)/90))*(1-ease((x-1204)/205))
      this.rest.set([x,y,z,ear,breath,bell(x,y,688,421,48,38),bell(x,y,681,473,73,20),clamp((731-y)/133)],j)
      this.v.set([x,y,z,u/tex.w,v/tex.h,0,0,0],j)
      const [a,length,coat]=follicle(x,y,head)
      this.hair.set([Math.cos(a),Math.sin(a),length,coat,0,0],i*6)
      this.planted[i]=tex.texels[(v*tex.w+u)*4+3]>100?1:0
      if(u+step<tex.w+1&&v+step<tex.h+1){
        indices.push(i,i+1,i+cols,i+cols,i+1,i+cols+1)
      }
    }
    this.indices=new Uint16Array(indices)
    // Coarser, silhouette-culled triangle groups for the CPU path.
    let low=[]
    for(let b=0;b<rows-1;b+=2)for(let a=0;a<cols-1;a+=2){
      let i=b*cols+a,u=Math.min(2,cols-1-a),v=Math.min(2,rows-1-b)*cols
      if(!this.planted[i]&&!this.planted[i+v]&&!this.planted[i+u]&&!this.planted[i+u+v]&&!this.planted[i+cols+1])continue
      low.push(i,i+u,i+v,i+v,i+u,i+v+u)
    }
    this.lod=new Uint16Array(low)
  }
  // Impulses are distributed along the whole swept capsule, including fast swipes.
  stroke(x0,y0,x1,y1,pressure,brush){
    const s=this.step,dx=x1-x0,dy=y1-y0,r=brush?66:51
    const c=this.cols,n=this.rows,tx=this.tex.x,ty=this.tex.y
    const left=clamp(Math.floor((Math.min(x0,x1)-tx-r)/s),0,c-1),right=clamp(Math.ceil((Math.max(x0,x1)-tx+r)/s),0,c-1)
    const up=clamp(Math.floor((Math.min(y0,y1)-ty-r)/s),0,n-1),bottom=clamp(Math.ceil((Math.max(y0,y1)-ty+r)/s),0,n-1)
    for(let a=up;a<=bottom;a++)for(let b=left;b<=right;b++){
      let i=a*c+b
      if(!this.planted[i])continue
      let k=i*7,j=i*6,px=b*s+tx-x0,py=a*s+ty-y0
      const fur=this.hair
      if(прядь(this.springs,k,dx,dy,px,py,r,pressure,brush,fur[j+2],fur[j+3]))this.awake.add(i)
    }
  }
  springStep(dt){
    const m=this.springs,v=this.v,fur=this.hair
    for(let i of this.awake){
      const k=i*7,j=i*8,l=i*6
      if(!распрямить(m,k,dt,fur[l+2])){
        this.awake.delete(i)
        m.fill(0,k,k+7)
      }
      v[j+5]=m[k];v[j+6]=m[k+1]
      v[j+7]=блеск(m,k,fur,l)
      fur[l+4]=m[k+4];fur[l+5]=Math.hypot(m[k],m[k+1])
    }
  }
  pose(p){
    const v=this.v,a=this.rest,m=this.springs
    let cy=Math.cos(p.yaw),sy=Math.sin(p.yaw),cx=Math.cos(p.pitch),sx=Math.sin(p.pitch),cz=Math.cos(p.roll),sz=Math.sin(p.roll)
    for(let j=0,k=0;j<a.length;j+=8,k+=7){
      let x=a[j],y=a[j+1],z=a[j+2]
      const press=m[k+4]
      z-=press*7
      x+=m[k]*.29;y+=m[k+1]*.29+press*2.7
      if(this.head){
        const ear=a[j+3],side=x<722?-1:1,flap=(side<0?p.leftEar:p.rightEar)*ear
        x+=flap*side-p.roll*ear*48
        y-=flap*.48+a[j+5]*p.sniff
        z+=flap*1.6+a[j+5]*p.sniff*2
        y+=a[j+6]*p.jaw
        // Skeletal rotations at the neck. The long snout has a much longer
        // moment arm than the forehead, and the ears trail each change of tilt.
        x-=725;y-=378;z-=25
        const rx=cy*x+sy*z,rz=cy*z-sy*x
        const ry=cx*y-sx*rz
        z=cx*rz+sx*y+25+p.reach
        const persp=2200/(2200-(z-a[j+2]))
        x=725+(cz*rx-sz*ry)*persp+p.lean
        y=378+(sz*rx+cz*ry)*persp+p.lift
      }else{
        const breath=a[j+4]*p.breath
        x+=breath*(x-801)*.006+p.lean*.32*a[j+7]*clamp(1-(x-706)/280)
        y-=breath*(2.5+.012*Math.max(0,x-806))
        z+=breath*8
        const perspective=1800/(1800-z+a[j+2])
        x=830+(x-830)*perspective;y=588+(y-588)*perspective
      }
      v[j]=x;v[j+1]=y;v[j+2]=z
    }
  }
  // Inverse projection for the pointer, using the local Jacobian of the animated mesh.
  contact(x,y){
    let rx=x,ry=y
    const t=this.tex,v=this.v,s=this.step,c=this.cols
    if(x<t.x-50||x>t.x+t.w+50||y<t.y-50||y>t.y+t.h+50)return null
    for(let k=0;k<3;k++){
      let u=clamp((rx-t.x)/s,0,c-1.001),w=clamp((ry-t.y)/s,0,this.rows-1.001)
      let a=Math.floor(u),b=Math.floor(w),j=(a+b*c)*8
      let xx=v[j]+(v[j+8]-v[j])*(u-a)+(v[j+c*8]-v[j])*(w-b)
      let yy=v[j+1]+(v[j+9]-v[j+1])*(u-a)+(v[j+c*8+1]-v[j+1])*(w-b)
      rx+=x-xx;ry+=y-yy
    }
    const u=Math.round(rx-t.x),w=Math.round(ry-t.y)
    if(u<0||w<0||u>=t.w||w>=t.h||t.texels[(w*t.w+u)*4+3]<70)return null
    const zone=область(rx,ry,this.head)
    return {part:this,x:rx,y:ry,zone}
  }
  position(x,y){
    let i=(Math.round((x-this.tex.x)/this.step)+Math.round((y-this.tex.y)/this.step)*this.cols)*8
    return {x:this.v[i],y:this.v[i+1]}
  }
}
