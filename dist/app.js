import {Renderer} from './render.js'
import {clamp,mix,ease} from './coat.js'
import {Puppy} from './stasya.js'
import {Sounds} from './sound.js'

const $=sel=>document.querySelector(sel)
const world=$('#world'),hint=$('#hint'),prefs=$('#settings'),picture=$('#picture')
const tools=[...document.querySelectorAll('.tool[data-id]')],icons=tools.map(el=>el.querySelector('img'))
const sound=new Sounds()
let dog=new Puppy(sound)
let render,mode=0,last=null,zoom=1,previous,raf,photoRequested=false,activeKey=false,cinema=false
let ptr={x:0,y:0,show:false,down:false,alpha:0,roll:0},cursorTimer=0
let touches=new Map(),pinch=0,baseZoom=1,panStart=0,panOrigin=0,feedDrag=null,serving=null,particles=[],lastMeter=-1,tipFor=0
const still=window.matchMedia('(prefers-reduced-motion: reduce)').matches
const saved=(key,defaultValue)=>{
  try{return JSON.parse(localStorage.getItem('stasya-'+key))??defaultValue}catch{return defaultValue}
}
const persist=(key,value)=>{try{localStorage.setItem('stasya-'+key,JSON.stringify(value))}catch{}}
function buttonState(id,icon,name){
  const button=$(id)
  button.querySelector('use').setAttribute('href','#'+icon)
  button.setAttribute('aria-label',name);button.title=name
}
function volumeUI(){
  let mute=sound.muted||sound.volume===0
  $('#loudness').value=mute?0:Math.round(sound.volume*100)
  $('#volume-number').textContent=$('#loudness').value+'%'
  $('#loudness').style.setProperty('--amt',$('#loudness').value+'%')
  buttonState('#sound',mute?'mute':'volume',mute?'Включить звук':'Выключить звук')
  sound.adjust()
}
function soundToggle(){
  sound.start()
  sound.muted=sound.volume>0&&!sound.muted
  if(!sound.volume)sound.volume=.65
  persist('mute',sound.muted);persist('volume',sound.volume)
  volumeUI();sound.click()
}
function settings(open){
  prefs.hidden=!open
  $('#settings-button').setAttribute('aria-expanded',String(open))
  hidePointer()
}
function hidePointer(){ptr.show=false;ptr.down=false;last=null;world.classList.remove('play')}
function guide(){
  if(!render)return
  let text=mode===0?'Погладь меня':'Причеши меня'
  const show=!dog.ночь&&$('#tips').checked&&((!dog.touched&&zoom<1.38)||dog.time<tipFor)&&!serving&&!feedDrag
  hint.classList.toggle('visible',show&&!cinema)
  if(!show)return
  const w=render.width,h=render.height,ear=render.screen(472,378)
  const low=ear.x<Math.max(215,hint.offsetWidth+44)||w/h<1.12
  hint.classList.toggle('above',low)
  if(hint.querySelector('span').textContent!==text)hint.querySelector('span').textContent=text
  if(low){
    let pt=render.screen(867,166)
    if(pt.y<150&&w/h>.66){
      const side=render.screen(1006,365)
      if(w-side.x>hint.offsetWidth+42){
        hint.classList.add('reverse')
        hint.style.left=(side.x+(w-side.x)*.47)+'px';hint.style.top=(side.y-40)+'px'
      }else hint.classList.remove('visible')
      return
    }
    hint.classList.remove('reverse')
    if(pt.y<138){hint.classList.remove('visible');return}
    hint.style.left=(w-hint.offsetWidth*.5-Math.max(25,w*.08))+'px'
    hint.style.top=(Math.max(121,pt.y-60))+'px'
  }else{
    hint.classList.remove('reverse')
    const left=clamp(ear.x-hint.offsetWidth*.66-34,18+hint.offsetWidth/2,w)
    hint.style.left=left+'px';hint.style.top=(ear.y+2)+'px'
  }
}
function setZoom(value){
  zoom=clamp(value,1,1.85)
  $('#zoom').value=Math.round(zoom*100)
  $('#zoom-number').textContent=parseFloat(zoom.toFixed(2)).toLocaleString('ru')+'×'
  $('#zoom').style.setProperty('--amt',((zoom-1)/.85*100)+'%')
  render?.zoom(zoom)
  guide()
}
function reward(x,y,count){
  if(!$('#effects').checked||still)return
  $('#heart-icon').animate([{transform:'scale(1)'},{transform:'scale(1.3) rotate(-8deg)'},{transform:'scale(1)'}],{duration:380})
  for(let i=0;i<count;i++){
    particles.push({x,y,dx:(Math.random()-.5)*(count>1?144:82),dy:98+Math.random()*83,ang:Math.random()*.75-.4,
      size:Math.min(render.width*.056,22)+Math.random()*10,start:dog.time+i*.083,life:1.04+Math.random()*.45})
  }
}
const heartShape=new Path2D('M0 13C-6 10-16 2-15-6C-14-14-4-16 0-8C5-16 15-14 15-5C15 2 6 10 0 13Z')
function drawHeart(c,h,t){
  if(t<0||t>=1)return
  c.save()
  const a=ease(t/.18)*(1-ease((t-.52)/.48))
  c.globalAlpha=a
  c.translate(h.x+h.dx*(.6+t)+Math.sin(t*5)*11,h.y-24-t*h.dy)
  let r=h.size/30*(.3+.7*ease(t/.18))*(1-.18*t)
  c.rotate(h.ang+Math.sin(t*7)*.14);c.scale(r,r)
  let g=c.createLinearGradient(-3,-12,4,13);g.addColorStop(0,'#ffb4a1');g.addColorStop(1,'#ff6d68')
  c.fillStyle=g;c.shadowColor='#59100f57';c.shadowBlur=6;c.shadowOffsetY=3;c.fill(heartShape)
  c.shadowBlur=0;c.shadowOffsetY=0;c.strokeStyle='#ffeddcda';c.lineWidth=2;c.lineCap='round'
  c.beginPath();c.moveTo(-10,-5);c.quadraticCurveTo(-9,-9,-6,-9);c.stroke()
  c.restore()
}
function stamp(c,index,x,y,w,rotation=0,alpha=1,center=false){
  c.save();c.translate(x,y);c.rotate(rotation);c.globalAlpha=clamp(alpha)
  c.shadowColor='#24130e73';c.shadowBlur=w*.13;c.shadowOffsetY=w*.065
  let a=center?.50:index===1?.37:.32
  c.drawImage(icons[index],-w*a,-w*a,w,w)
  c.restore()
}
function fx(dt){
  const c=render.fx,w=render.width,h=render.height,t=dog.time
  c.clearRect(0,0,w,h)
  if(!still){
    // A few barely visible motes crossing the band of sunlight.
    for(let i=0;i<18;i++){
      const a=i*387.52
      const x=w*(.65+.37*Math.sin(a)+.045*Math.sin(t*.21+i)),y=h*(.41+.36*Math.cos(a*4)+.061*Math.cos(t*.22+i))
      c.fillStyle='rgba(255,235,184,'+(.055+.09*(1+Math.sin(a+t*.87)))+')'
      c.beginPath();c.arc(x,y,.6+i%4*.34,0,Math.PI*2);c.fill()
    }
  }
  particles=particles.filter(h=>t-h.start<h.life)
  for(let h of particles)drawHeart(c,h,(t-h.start)/h.life)
  const show=ptr.show&&!serving&&!feedDrag&&t<cursorTimer&&prefs.hidden
  ptr.alpha=mix(ptr.alpha,show?1:0,1-Math.exp(-dt*23))
  if(!show&&!ptr.down)world.classList.remove('play')
  if(ptr.alpha>.025){
    const s=clamp(w*.075,62,99)*(ptr.down?.93:1)
    stamp(c,mode,ptr.x,ptr.y,s,ptr.roll,ptr.alpha*(ptr.down?.93:.88))
  }
  if(feedDrag?.moved)stamp(c,2,feedDrag.x,feedDrag.y,86,-.14,1,true)
  if(serving){
    const elapsed=t-dog.feedAt
    const muzzle=render.skins[1].position(681,469)
    const target=render.screen(muzzle.x,muzzle.y)
    let k=ease(elapsed/.47)
    if(elapsed<.61){
      let size=clamp(render.cam.unit*107,76,145)
      let x=mix(serving.x,target.x,k),y=mix(serving.y,target.y,k)-Math.sin(k*Math.PI)*Math.min(120,w*.14,.32*Math.hypot(target.x-serving.x,target.y-serving.y))
      stamp(c,2,x,y,size*(.81+.19*k)*(1-ease((elapsed-.41)/.20)),k*.67,1,true)
    }
    if(elapsed>=.49&&!serving.ate){
      serving.ate=true;reward(target.x+54,target.y-54,3)
    }
    if(elapsed>.48&&elapsed<.95){
      let v=(elapsed-.48)/.47
      c.save();c.globalAlpha=1-v
      for(let i=0;i<18;i++){
        c.fillStyle=i%3?'#da8640':'#ffce87'
        const u=Math.sin(i*81.3)
        c.beginPath();c.arc(target.x+v*u*84,target.y-v*(.6+Math.cos(i*77))*64+v*v*140,1.2+i%4*.56,0,Math.PI*2);c.fill()
      }c.restore()
    }
    if(elapsed>1.55){serving=null;tools[2].setAttribute('aria-pressed','false');tools[mode].setAttribute('aria-pressed','true')}
  }
}
function setMode(n){
  settings(false);sound.start()
  if(n===2){
    let b=tools[2].getBoundingClientRect()
    serve(b.x+b.width*.5,b.y+b.height*.36);return
  }
  mode=n;tipFor=dog.time+3.4
  if(!serving)tools.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===n)))
  sound.click();guide()
}
function serve(x,y){
  sound.start()
  if(!render||!dog.eat())return
  if(dog.ночь)light(false)
  if(render.pan!==0){render.pan=0;setZoom(zoom)}
  hidePointer();serving={x,y,ate:false};tipFor=0
  tools.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===2)))
  guide()
}
function touch(x,y,press,tap,autoplay=false){
  if(!render||serving||!prefs.hidden||picture.open)return
  const hit=render.hit(x,y)
  let distance=last?Math.hypot(last.x-x,last.y-y):0
  if(!autoplay){
    ptr.x=x;ptr.y=y;ptr.show=!!hit||ptr.down
    ptr.roll=mix(ptr.roll,last?clamp((x-last.x)*.014,-.4,.4):0,.35)
    cursorTimer=dog.time+(ptr.down?120:2.5)
    world.classList.toggle('play',ptr.show)
  }
  if(!hit){last=null;return}
  if(!press&&!tap&&(!last||distance<.85)){
    if(!last)last={x,y,hit}
    return
  }
  const prev=last&&last.hit.part===hit.part&&distance<220&&!tap?last.hit:hit
  const dist=tap?0:Math.min(distance/render.cam.unit,70)
  let pressure=press||.47
  hit.part.stroke(prev.x,prev.y,hit.x,hit.y,pressure,mode===1)
  if(tap||dist>.28||press){
    dog.pat(hit,dist,pressure,mode===1,tap,{x,y},reward)
    tipFor=0;hint.classList.remove('visible')
  }
  last={x,y,hit}
}
function move(e){
  if(!render||!prefs.hidden)return
  if(touches.has(e.pointerId))touches.set(e.pointerId,[e.clientX,e.clientY])
  if(touches.size>=2){
    const [p,q]=touches.values(),d=Math.hypot(p[0]-q[0],p[1]-q[1])
    render.pan=panStart+(panOrigin-(p[0]+q[0])*.5)/render.cam.unit
    setZoom(baseZoom*d/Math.max(1,pinch))
    return
  }
  if(e.pointerType==='touch'&&!ptr.down)return
  if(!e.isPrimary&&e.pointerType!=='mouse')return
  touch(e.clientX,e.clientY,ptr.down?(e.pointerType==='pen'?.4+e.pressure:1):0,false)
}
world.addEventListener('pointerdown',e=>{
  if(e.button!==0||!render)return
  if(!prefs.hidden){settings(false);return}
  e.preventDefault();sound.start()
  world.setPointerCapture(e.pointerId)
  touches.set(e.pointerId,[e.clientX,e.clientY])
  if(touches.size>1){
    const [p,q]=touches.values()
    panStart=render.pan;panOrigin=(p[0]+q[0])*.5
    pinch=Math.hypot(p[0]-q[0],p[1]-q[1]);baseZoom=zoom;hidePointer();return
  }
  ptr.down=true;last=null
  touch(e.clientX,e.clientY,1,true)
})
world.addEventListener('pointermove',move)
function end(e){
  touches.delete(e.pointerId)
  ptr.down=false;ptr.roll=0
  if(e.pointerType!=='mouse')hidePointer()
  else cursorTimer=dog.time+1.4
}
world.addEventListener('pointerup',end)
world.addEventListener('pointercancel',end)
world.addEventListener('pointerleave',()=>{if(!ptr.down)hidePointer()})
world.addEventListener('wheel',e=>{
  if(!prefs.hidden)return
  e.preventDefault()
  setZoom(zoom*Math.exp(-e.deltaY*.0012))
},{passive:false})
let ignoreClickUntil=0
tools[2].addEventListener('pointerdown',e=>{
  if(e.button!==0||!render||serving)return
  feedDrag={x:e.clientX,y:e.clientY,ox:e.clientX,oy:e.clientY}
  sound.start();hidePointer();tools[2].setPointerCapture(e.pointerId)
})
tools[2].addEventListener('pointermove',e=>{
  if(!feedDrag)return
  feedDrag.x=e.clientX;feedDrag.y=e.clientY
  if(Math.hypot(e.clientX-feedDrag.ox,e.clientY-feedDrag.oy)>12){
    feedDrag.moved=true;hint.classList.remove('visible')
  }
})
tools[2].addEventListener('pointerup',e=>{
  if(feedDrag?.moved){ignoreClickUntil=performance.now()+360;serve(e.clientX,e.clientY)}
  feedDrag=null
})
tools[2].addEventListener('pointercancel',()=>{feedDrag=null;guide()})
tools.forEach((el,i)=>el.addEventListener('click',()=>{if(i!==2||performance.now()>ignoreClickUntil)setMode(i)}))

function light(night){
  dog.свет(night)
  const b=$('#sleep')
  b.setAttribute('aria-pressed',String(night))
  b.title=night?'Впустить дневной свет':'Приглушить свет и убаюкать Стасю'
  $('#sleep-label').textContent=night?'Разбудить':'Убаюкать'
  b.querySelector('img').src=night?'art/sun.svg':'art/moon.svg'
  document.body.classList.toggle('night',night)
  guide()
}
$('#sleep').onclick=()=>{
  settings(false);sound.start();sound.click();light(!dog.ночь)
}
function requestPicture(){
  if(!render)return
  settings(false);sound.start();photoRequested=true
}
function capture(){
  photoRequested=false
  const data=render.snapshot()
  const photo=$('#snapshot'),link=$('#download')
  if(link.href.startsWith('blob:'))URL.revokeObjectURL(link.href)
  photo.src=data;link.href=data
  // Use a file URL for mobile browsers with restrictions on data: downloads.
  const bytes=atob(data.split(',')[1])
  const binary=new Uint8Array(bytes.length)
  for(let i=0;i<bytes.length;i++)binary[i]=bytes.charCodeAt(i)
  link.href=URL.createObjectURL(new Blob([binary],{type:'image/jpeg'}))
  sound.shutter()
  if(!still)$('#flash').animate([{opacity:.64},{opacity:0}],{duration:290})
  if(!picture.open)picture.showModal()
}
$('#camera-button').onclick=requestPicture
$('#back').onclick=()=>picture.close()
$('#picture .close').onclick=()=>picture.close()
picture.onclick=e=>{if(e.target===picture)picture.close()}
picture.onclose=()=>{previous=performance.now();raf=requestAnimationFrame(loop)}
$('#settings-button').onclick=()=>{settings(prefs.hidden);sound.start();sound.click()}
$('#settings .close').onclick=()=>settings(false)
$('#sound').onclick=soundToggle
$('#loudness').oninput=e=>{
  sound.volume=e.target.value/100;sound.muted=false
  persist('mute',false);persist('volume',sound.volume);sound.start();volumeUI()
}
$('#loudness').onchange=()=>sound.rub(.9,0,false)
$('#zoom').oninput=e=>setZoom(e.target.value/100)
for(const name of ['effects','tips']){
  const elem=$('#'+name)
  elem.checked=saved(name,true)
  elem.onchange=()=>{
    persist(name,elem.checked)
    if(name==='tips'&&elem.checked)tipFor=dog.time+4
    if(name==='effects'&&!elem.checked)particles=[]
    guide()
  }
}
$('#restart').onclick=()=>{
  dog=new Puppy(sound);last=null;particles=[];serving=feedDrag=null;tipFor=0;lastMeter=-1
  if(!render)return
  for(const s of render.skins){
    s.springs.fill(0);s.springStep(0)
  }
  light(false);render.pan=0;setZoom(1);setMode(0);sound.click()
}
function showFull(){
  const active=!!(cinema||document.fullscreenElement||document.webkitFullscreenElement)
  buttonState('#fullscreen',active?'exit':'full',active?'Выйти из полноэкранного режима':'На весь экран')
  document.body.classList.toggle('cinema',cinema);guide()
}
async function toggleFull(){
  const root=document.documentElement
  settings(false)
  if(cinema){cinema=false;showFull();return}
  try{
    if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document)
    else await (root.requestFullscreen||root.webkitRequestFullscreen).call(root)
  }catch{cinema=true}
  showFull()
}
$('#fullscreen').onclick=toggleFull
document.addEventListener('fullscreenchange',showFull)
document.addEventListener('webkitfullscreenchange',showFull)
document.addEventListener('keydown',e=>{
  if(picture.open||!render)return
  if(e.code==='Escape'){
    if(!prefs.hidden){settings(false);$('#settings-button').focus()}
    if(cinema){cinema=false;showFull()}
    return
  }
  if(!prefs.hidden||e.altKey||e.ctrlKey||e.metaKey)return
  if(['1','2','3'].includes(e.key)&&!e.repeat){setMode(+e.key-1);return}
  if(e.key==='4'&&!e.repeat)$('#sleep').click()
  if(e.code==='KeyM'&&!e.repeat)soundToggle()
  if(e.code==='KeyF'&&!e.repeat)toggleFull()
  if(e.code==='KeyP'&&!e.repeat)requestPicture()
  if(e.code==='Space'&&!e.target.closest('button,input,a')){
    e.preventDefault()
    if(!activeKey){sound.start();activeKey=dog.time+.001;hidePointer()}
  }
})
document.addEventListener('keyup',e=>{if(e.code==='Space'){activeKey=false;last=null}})
window.addEventListener('blur',()=>{hidePointer();activeKey=false;feedDrag=null;touches.clear()})
window.addEventListener('resize',()=>{if(render){render.pan=0;render.resize()}guide()})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){cancelAnimationFrame(raf);sound.ctx?.suspend().catch(()=>{})}
  else if(render&&!picture.open){
    previous=performance.now();cancelAnimationFrame(raf);raf=requestAnimationFrame(loop)
    sound.ctx?.resume().catch(()=>{})
  }
})

function updateMood(){
  let n=Math.round(dog.mood)
  if(n!==lastMeter){
    $('#track i').style.width=n+'%';$('#track').setAttribute('aria-valuenow',n);lastMeter=n
  }
  let label=dog.name()
  if($('#feeling').textContent!==label)$('#feeling').textContent=label
}
function loop(ms){
  if(picture.open||document.hidden)return
  const dt=clamp((ms-previous)*.001,.001,.105)
  previous=ms
  if(activeKey!==false&&!serving){
    const phase=(dog.time-activeKey)*4
    const a=render.screen(901+26*Math.sin(phase),407-72*Math.cos(phase))
    ptr.x=a.x;ptr.y=a.y;ptr.show=true;cursorTimer=dog.time+.2
    touch(a.x,a.y,1,!last,true)
  }else if(ptr.down&&last&&prefs.hidden&&touches.size===1&&dog.time-dog.lastTouch>.04){
    touch(ptr.x,ptr.y,.82,false)
  }
  let at=feedDrag||((ptr.show&&dog.time<cursorTimer)?ptr:null)
  const look=at?{x:render.cam.l+at.x/render.cam.unit,y:render.cam.t+at.y/render.cam.unit}:null
  const p=dog.step(dt,look)
  render.draw(p,dt)
  render.lighting(dog.темнота)
  if(tipFor>0&&dog.time>tipFor){tipFor=0;guide()}
  updateMood();fx(dt)
  if(photoRequested){capture();return}
  raf=requestAnimationFrame(loop)
}
async function init(){
  if(location.pathname.startsWith('/play/'))$('.source').remove()
  const art={}
  sound.volume=clamp(saved('volume',.65));sound.muted=!!saved('mute',false);volumeUI()
  await Promise.all(['stasya','room','eyelids','lick'].map(async name=>{
    const im=new Image();im.src='art/'+name+'.webp';await im.decode();art[name]=im
  }))
  render=new Renderer(art)
  setZoom(1);guide()
  document.fonts.ready.then(guide)
  previous=performance.now()
  loop(previous+10)
}
init().catch(err=>{console.error(err);$('#feeling').textContent='Обнови страницу'})
