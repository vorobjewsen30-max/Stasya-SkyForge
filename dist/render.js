import {surface,clamp,mix,ease,W,H,Textures,Skin} from './coat.js'

function program(gl,vert,frag){
  let p=gl.createProgram()
  for(let [type,src] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
    const sh=gl.createShader(type)
    gl.shaderSource(sh,src);gl.compileShader(sh)
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh))
    gl.attachShader(p,sh)
  }
  gl.linkProgram(p)
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
  return p
}
const project=`
uniform vec4 view;
vec4 project(vec3 p){
  return vec4((p.xy-view.xy)*view.zw+vec2(-1.,1.),-p.z/1200.,1.);
}`
const vertex=`
attribute vec3 pos;
attribute vec2 uv;
attribute vec3 coat;
varying vec2 vUV;
varying vec3 vFiber;
`+project+`
void main(){
  gl_Position = project(pos);
  vUV=uv;
  vFiber=coat;
}`
const pixel=`
precision highp float;
varying vec2 vUV;
varying vec3 vFiber;
uniform sampler2D skin;
uniform vec2 size;
void main(){
  vec2 bend=vFiber.xy;
  vec4 c=texture2D(skin,vUV);
  if(dot(bend,bend)>.008 || abs(vFiber.z)>.002){
    // Tangential specular lobe follows the guide direction. Sample the
    // individual hair tips at a different depth than the coat underneath.
    vec4 tip=texture2D(skin,vUV-bend*0.52/size);
    vec3 n=texture2D(skin,vUV+vec2(.86,-.4)/size).rgb;
    float ridge=clamp(dot(c.rgb-n,vec3(.3,.55,.15))*3.,-.3,.35);
    float sheen=clamp(vFiber.z,-.39,.56);
    float flex=min(length(bend)*.105,1.);
    c.rgb=mix(c.rgb,tip.rgb,.35*flex);
    c.rgb=c.rgb*(1.+sheen*.72+ridge*flex*.5)+vec3(1.,.79,.6)*(max(0.,sheen)*.19+ridge*.10*flex);
  }
  gl_FragColor=c;
}`
const hairVert=`
attribute vec3 pos;
attribute vec4 rgba;
varying vec4 col;
`+project+`
void main(){gl_Position=project(pos);col=rgba;}`
const hairPix=`
precision mediump float;
varying vec4 col;
void main(){ gl_FragColor=col; }`

// Small deterministic tufts are attached to a spring guide. Each filament
// has a root, a flexing middle and a finer tip, projected on the moving skin.
class Fur{
  constructor(skin){
    this.data=new Float32Array(7*4*46000)
    this.skin=skin
    this.edge=[]
    for(let i=skin.cols+1;i<skin.planted.length-skin.cols-1;i++){
      const n=skin.planted
      if(n[i]&&(!n[i-1]||!n[i+1]||!n[i-skin.cols]||!n[i+skin.cols])&&skin.v[i*8+1]<528)this.edge.push(i)
    }
    let seed=87359
    const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296}
    this.seeds=Float32Array.from({length:4096},rand)
  }
  build(){
    this.len=0
    for(let i of this.edge)this.tuft(i,true)
    for(let i of this.skin.awake)this.tuft(i,false)
    return this.len
  }
  tuft(i,edge){
    let s=this.skin,g=s.hair,k=i*6,j=i*8,p=s.v,m=s.springs,step=s.step
    const energy=clamp(g[k+4]+g[k+5]*.17),cover=g[k+3]
    if((!edge&&energy<.015)||cover<.04||this.len>this.data.length-1400)return
    const x=p[j],y=p[j+1],z=p[j+2],dx=g[k],dy=g[k+1],bx=p[j+5],by=p[j+6],press=g[k+4]
    const len=g[k+2],rx=s.rest[j]-s.tex.x,ry=s.rest[j+1]-s.tex.y
    const count=edge?4:s.head?9:24
    const tilt=(bx*dy-by*dx)*.086
    const lift=clamp(-(bx*dx+by*dy)/len)
    const coat=s.tex.texels,seed=this.seeds,d=this.data
    const alpha=(edge?.16:energy*.53)*cover
    let a=this.len
    for(let n=0;n<count;n++){
      const r=(i*73+n*11)%4084
      const u=(seed[r]-.5)*step,v=(seed[r+1]-.5)*step
      const t=((ry+v+.5|0)*s.tex.w+(rx+u+.5|0))*4
      if(coat[t+3]<120)continue
      const jitter=(seed[r+2]-.5)*.81,variation=(.52+seed[r+3]*.63)*(1-press*.26)
      const l=len*variation*(edge?.66:.9)
      let hx=(dx+jitter*.36)*l,hy=(dy+jitter*.34)*l
      let tx=hx+bx*variation,ty=hy+by*variation
      const bound=Math.min(1,len*1.25/(Math.hypot(tx,ty)+.01))
      tx*=bound;ty*=bound
      const light=(seed[r+4]-.57)*.315+Math.max(0,tilt)*.067+lift*.052
      const red=coat[t]/255+light,green=coat[t+1]/255+light*.83,blue=coat[t+2]/255+light*.66
      const rootX=x+u,rootY=y+v
      const midX=rootX+tx*.27+hx*.23,midY=rootY+ty*.27+hy*.23-2.6*lift
      const tipX=rootX+tx,tipY=rootY+ty-2*lift
      for(let f=0;f<4;f++){
        d[a++]=f===0?rootX:f===3?tipX:midX
        d[a++]=f===0?rootY:f===3?tipY:midY
        d[a++]=z+(f===0?0:f===3?2:4+lift*3)
        d[a++]=red;d[a++]=green;d[a++]=blue
        d[a++]=alpha*(f===0?.34:f===3?.18:.97)
      }
    }
    this.len=a
  }
}
class GPU{
  constructor(gl,skins){
    this.gl=gl
    this.body=program(gl,vertex,pixel)
    this.hair=program(gl,hairVert,hairPix)
    this.buf=gl.createBuffer()
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0,0,0,0)
    for(let s of skins){
      s.buffer=gl.createBuffer();s.ebo=gl.createBuffer();s.texture=gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D,s.texture)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,s.tex.c.canvas)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,s.ebo)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,s.indices,gl.STATIC_DRAW)
    }
  }
  format(prog,buf,fields,stride,camera){
    const gl=this.gl
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER,buf)
    let off=0
    for(let [attr,n] of fields){
      let a=gl.getAttribLocation(prog,attr)
      gl.enableVertexAttribArray(a)
      gl.vertexAttribPointer(a,n,gl.FLOAT,false,stride*4,off*4)
      off+=n
    }
    gl.uniform4f(gl.getUniformLocation(prog,'view'),camera.l,camera.t,2/camera.w,-2/camera.h)
  }
  draw(skins,cam,patch){
    const gl=this.gl
    gl.viewport(0,0,gl.canvas.width,gl.canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT)
    for(let s of skins){
      this.format(this.body,s.buffer,[['pos',3],['uv',2],['coat',3]],8,cam)
      gl.bindTexture(gl.TEXTURE_2D,s.texture)
      if(s.head&&patch)gl.texSubImage2D(gl.TEXTURE_2D,0,590-s.tex.x,210-s.tex.y,gl.RGBA,gl.UNSIGNED_BYTE,patch)
      gl.uniform2f(gl.getUniformLocation(this.body,'size'),s.tex.w,s.tex.h)
      gl.bufferData(gl.ARRAY_BUFFER,s.v,gl.DYNAMIC_DRAW)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,s.ebo)
      gl.drawElements(gl.TRIANGLES,s.indices.length,gl.UNSIGNED_SHORT,0)
      const n=s.fur.build()
      if(n){
        this.format(this.hair,this.buf,[['pos',3],['rgba',4]],7,cam)
        gl.bufferData(gl.ARRAY_BUFFER,s.fur.data.subarray(0,n),gl.DYNAMIC_DRAW)
        gl.drawArrays(gl.LINES,0,n/7)
      }
    }
  }
}
// Software rasterizer for devices where WebGL is disabled. Uses the same 3D
// joints and guide state, with bilinear texture lookup and a capped pixel budget.
class CPU{
  constructor(c){
    this.ctx=c.getContext('2d')
    this.tmp=surface(1,1,true)
    document.body.classList.add('software')
  }
  draw(skins,cam,patch){
    const ctx=this.ctx
    const width=ctx.canvas.width,height=ctx.canvas.height,unit=width/cam.w
    ctx.clearRect(0,0,width,height)
    for(let s of skins){
      const tex=s.tex
      if(s.head&&patch){
        const {data}=patch.getContext('2d').getImageData(0,0,264,284)
        for(let row=0;row<284;row++){
          tex.texels.set(data.subarray(row*1056,(row+1)*1056),((70+row)*tex.w+150)*4)
        }
      }
      const x0=clamp(Math.floor((tex.x-56-cam.l)*unit),0,width),y0=clamp(Math.floor((tex.y-56-cam.t)*unit),0,height)
      const w=Math.min(width-x0,Math.ceil((tex.w+112)*unit)),h=Math.min(height-y0,Math.ceil((tex.h+112)*unit))
      if(w<=0||h<=0)continue
      if(!s.out||s.out.width!==w||s.out.height!==h)s.out=ctx.createImageData(w,h)
      const out=s.out.data
      out.fill(0)
      const v=s.v,idx=s.lod,src=tex.texels,tw=tex.w,th=tex.h,step=tw*4
      for(let t=0;t<idx.length;t+=3){
        const i=idx[t]*8,j=idx[t+1]*8,k=idx[t+2]*8
        const ax=(v[i]-cam.l)*unit-x0-.5,ay=(v[i+1]-cam.t)*unit-y0-.5
        const bx=(v[j]-v[i])*unit,by=(v[j+1]-v[i+1])*unit
        const cx=(v[k]-v[i])*unit,cy=(v[k+1]-v[i+1])*unit
        const area=bx*cy-cx*by
        if(area<=.0001)continue
        const L=Math.max(0,Math.ceil(ax+Math.min(0,bx,cx)-.001)),R=Math.min(w-1,Math.floor(ax+Math.max(0,bx,cx)+.001))
        const U=Math.max(0,Math.ceil(ay+Math.min(0,by,cy)-.001)),D=Math.min(h-1,Math.floor(ay+Math.max(0,by,cy)+.001))
        let dx=cy/area,dy=-cx/area,ex=-by/area,ey=bx/area
        for(let y=U;y<=D;y++){
          let b=(L-ax)*dx+(y-ay)*dy,c=(L-ax)*ex+(y-ay)*ey
          for(let x=L;x<=R;x++,b+=dx,c+=ex){
            if(b<-.0001||c<-.0001||b+c>1.0001)continue
            let a=1-b-c
            let u=(a*v[i+3]+b*v[j+3]+c*v[k+3])*tw-.5,vv=(a*v[i+4]+b*v[j+4]+c*v[k+4])*th-.5
            const o=(y*w+x)*4,pu=u|0,pv=vv|0,q=(pv*tw+pu)*4
            if(src[q+3]===0)continue
            const shade=1+.8*(a*v[i+7]+b*v[j+7]+c*v[k+7])
            u-=pu;vv-=pv
            for(let f=0;f<3;f++){
              const top=src[q+f]*(1-u)+src[q+f+4]*u
              const bot=src[q+f+step]*(1-u)+src[q+f+step+4]*u
              out[o+f]=(top*(1-vv)+bot*vv)*shade+Math.max(0,shade-1)*35
            }
            out[o+3]=src[q+3]
          }
        }
      }
      // Rasterize bent filaments into the same local tile, without per-strand
      // Canvas state changes. Taper intensity towards the free tip.
      if(s.awake.size){
        const n=s.fur.build(),a=s.fur.data
        const baseX=cam.l*unit+x0,baseY=cam.t*unit+y0
        for(let i=0;i<n;i+=56){
          const x=a[i]*unit-baseX,y=a[i+1]*unit-baseY
          const dx=(a[i+21]-a[i])*unit,dy=(a[i+22]-a[i+1])*unit
          const midX=(a[i+7]-a[i])*unit-dx*.5,midY=(a[i+8]-a[i+1])*unit-dy*.5
          const steps=1+(Math.max(Math.abs(dx),Math.abs(dy))|0)
          const line=a[i+13]*.94
          const r=a[i+3]*255,g=a[i+4]*255,b=a[i+5]*255
          for(let t=0;t<steps;t++){
            const l=t/steps,curve=4*l*(1-l)
            let px=x+dx*l+curve*midX|0,py=y+dy*l+curve*midY|0
            if(px<0||py<0||px>=w||py>=h)continue
            const o=(px+py*w)*4,weight=line*(.25+.75*curve)
            out[o]+=(r-out[o])*weight;out[o+1]+=(g-out[o+1])*weight;out[o+2]+=(b-out[o+2])*weight
          }
        }
      }
      const tmp=this.tmp
      if(tmp.canvas.width<w)tmp.canvas.width=w
      if(tmp.canvas.height<h)tmp.canvas.height=h
      tmp.putImageData(s.out,0,0)
      ctx.drawImage(tmp.canvas,0,0,w,h,x0,y0,w,h)
    }
  }
}
export class Renderer{
  constructor(art){
    this.textures=new Textures(art)
    this.skins=this.textures.parts.map((tex,i)=>new Skin(tex,i===1))
    for(const s of this.skins)s.fur=new Fur(s)
    const canvas=this.canvas=document.querySelector('#puppy')
    this.room=document.querySelector('#room')
    this.dusk=document.querySelector('#dusk')
    this.overlay=document.querySelector('#fx')
    this.fx=this.overlay.getContext('2d')
    let gl
    try{
      gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'high-performance'})
      if(gl){
        this.backend=new GPU(gl,this.skins)
        canvas.addEventListener('webglcontextlost',e=>e.preventDefault())
        canvas.addEventListener('webglcontextrestored',()=>{this.backend=new GPU(gl,this.skins)})
      }
    }catch(error){
      console.warn('Software rendering',error)
      this.canvas=canvas.cloneNode()
      canvas.replaceWith(this.canvas)
    }
    if(!this.backend){this.software=true;this.backend=new CPU(this.canvas)}
    this._zoom=1;this.pan=0
    this.resize()
  }
  resize(){
    const w=this.width=this.room.clientWidth,h=this.height=this.room.clientHeight
    const dpr=this.dpr=Math.min(devicePixelRatio||1,2.4,Math.sqrt(4.5e6/(w*h)))
    for(let c of [this.room,this.overlay,this.canvas,this.dusk]){
      let r=(this.software&&c===this.canvas)?Math.min(dpr,Math.sqrt(1.7e6/(w*h))):dpr
      c.width=Math.round(w*r);c.height=Math.round(h*r)
    }
    this.fx.setTransform(dpr,0,0,dpr,0,0)
    this.zoom(this._zoom)
  }
  zoom(amount){
    this._zoom=amount
    const w=this.width,h=this.height,aspect=w/h
    let unit=Math.min(Math.max(h/1010,w/W),h/815)
    if(aspect<.91)unit=Math.min(unit,w/577)
    if(aspect<.75&&h<715)unit=Math.min(unit,Math.max(h*.55,h-231)/641)
    unit*=amount
    let vw=w/unit,vh=h/unit
    let portrait=ease((1.28-aspect)/.63),tight=ease((amount-1)/.85)
    let focusX=mix(832,735,Math.max(portrait,tight))
    if(aspect<1.6&&!portrait)focusX=mix(806,740,tight)
    // Two-finger horizontal movement can reach the back on a portrait screen.
    const maxRight=Math.max(0,Math.min(W-vw*.5,1260)-focusX)
    this.pan=clamp(this.pan,Math.min(0,565-focusX),maxRight)
    focusX+=this.pan
    let focusY=mix(496,455,portrait)-119*tight
    if(aspect>=1.46)focusY=523-140*tight
    if(aspect>1.89)focusY=527-133*tight
    if(aspect<.75)focusY=mix(474,452,ease((h-585)/195))-98*tight
    if(aspect>1.45&&h<561)focusY=mix(544,393,tight)
    let l=vw>W?(W-vw)/2:clamp(focusX-vw*.5,0,W-vw),t=focusY-vh*.5
    this.cam={w:vw,h:vh,l,t,unit}
    const lamp=aspect<.84?{x:w*.26,y:(426-t)*unit*.36}:this.screen(315,176)
    const night=this.dusk.getContext('2d')
    const light=night.createRadialGradient(lamp.x,lamp.y,0,lamp.x,lamp.y,Math.max(h*.7,w*.6))
    light.addColorStop(0,'rgba(255,154,66,.10)')
    light.addColorStop(.14,'rgba(69,29,25,.22)')
    light.addColorStop(.46,'rgba(21,17,42,.49)')
    light.addColorStop(1,'rgba(6,13,39,.79)')
    night.setTransform(this.dpr,0,0,this.dpr,0,0)
    night.clearRect(0,0,w,h)
    night.fillStyle=light
    night.fillRect(0,0,w,h)
    this.lighting(this.dark||0)
    const ctx=this.room.getContext('2d'),img=this.textures.bg,d=this.dpr
    ctx.setTransform(unit*d,0,0,unit*d,-l*unit*d,-t*unit*d)
    ctx.imageSmoothingQuality='high'
    // Extend defocused edges on very tall phones or ultrawide monitors.
    const extra=Math.max(0,-t),under=Math.max(0,t+vh-H)
    if(extra)ctx.drawImage(img,0,0,W,90,0,-extra-1,W,extra+93)
    if(under)ctx.drawImage(img,0,H-90,W,90,0,H-92,W,under+93)
    const top=extra?90:0,bot=under?H-90:H
    ctx.drawImage(img,0,top,W,bot-top,0,top,W,bot-top)
    if(aspect<.84&&t<415){
      // In portrait, use the whole out-of-focus lamp instead of stretching
      // the narrow strip above the dog's forehead.
      const upper=surface(Math.ceil(vw),Math.ceil(426-t))
      const bh=upper.canvas.height,bw=upper.canvas.width
      const area=Math.max(510,bw*.92)
      upper.drawImage(this.textures.img.room,Math.max(35,315-.26*area),0,area,426,0,0,bw,bh)
      const fade=upper.createLinearGradient(0,bh-101,0,bh)
      fade.addColorStop(0,'#fff');fade.addColorStop(1,'#fff0')
      upper.globalCompositeOperation='destination-in'
      upper.fillStyle=fade;upper.fillRect(0,0,bw,bh)
      ctx.drawImage(upper.canvas,l,t,vw,426-t)
    }
    if(l<0){
      const n=-l
      for(const sign of [-1,1]){
        ctx.save()
        ctx.translate(sign<0?0:W,0);ctx.scale(-1,1)
        ctx.drawImage(img,sign<0?0:W-76,0,76,H,sign<0?-1:-n-1,0,n+2,H)
        ctx.restore()
      }
    }
  }
  screen(x,y){
    return {x:(x-this.cam.l)*this.cam.unit,y:(y-this.cam.t)*this.cam.unit}
  }
  hit(x,y){
    x=x/this.cam.unit+this.cam.l;y=y/this.cam.unit+this.cam.t
    return this.skins[1].contact(x,y)||this.skins[0].contact(x,y)
  }
  draw(p,dt){
    const face=this.textures.face(p)
    for(const s of this.skins){s.springStep(dt);s.pose(p)}
    const patch=face?this.textures.parts[1].c.canvas:null
    if(face){
      // Copy the entire rectangle including the unchanged contour texels.
      const ct=this.textures.plate
      ct.clearRect(0,0,264,284);ct.drawImage(patch,150,70,264,284,0,0,264,284)
    }
    this.backend.draw(this.skins,this.cam,face?this.textures.plate.canvas:null)
  }
  lighting(level){
    this.dark=Math.round(level*80)/80
    const opacity=String(this.dark)
    if(this.dusk.style.opacity!==opacity)this.dusk.style.opacity=opacity
  }
  snapshot(){
    const out=surface(this.room.width,this.room.height)
    out.drawImage(this.room,0,0);out.drawImage(this.canvas,0,0,out.canvas.width,out.canvas.height)
    if(this.dark){out.globalAlpha=this.dark;out.drawImage(this.dusk,0,0)}
    return out.canvas.toDataURL('image/jpeg',.962)
  }
}
