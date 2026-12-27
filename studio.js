'use strict';
(() => {
const $=id=>document.getElementById(id), canvas=document.querySelector('canvas');
const dialog=document.querySelector('dialog'), bar=document.querySelector('progress');
const loading=$('loading'), body=document.body, sleep=ms=>new Promise(r=>setTimeout(r,ms));
const presets={
  Portrait:[.58,.122,2.975,-.014,-.062,.478,34],
  Wide:[.85,.14,4.55,0,-.16,.15,44],
  Profile:[1.28,.085,3.88,0,-.14,.10,41],
  Face:[.77,.075,2.09,0,.19,1.04,31],
  Low:[.80,-.15,3.95,0,-.06,.14,45],
  Overhead:[.46,1.18,4.17,0,0,.08,41],
  Glide:[-.56,.04,3.62,0,-.13,.22,40],
  Reef:[-1.02,.40,4.05,0,-.18,.10,46]
};
const controls={}, initial={}, sculptNames=[];
let cam,view,dirty=true,playing=true,compare=false,busy=false,cancel=false,time=1.15;
let last=0,frames=0,statTime=0,gl,remain=null;
const programs={};
function message(text){loading.textContent=text;loading.hidden=!text}
function track(input){
  input.style.setProperty('--progress',((input.value-input.min)/(input.max-input.min)*100)+'%');
}
function slider(group,key,title,min,max,val,step=.01){
  const row=document.createElement('label');
  row.className='param';
  row.innerHTML='<span>'+title+'</span><output></output><input type="range" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+val+'">';
  $(group).append(row);
  const input=$(key);
  initial[key]=val;
  if(group==='sliders')sculptNames.push(key);
  input.oninput=()=>{
    controls[key]=+input.value;
    row.querySelector('output').value=controls[key].toFixed(step<.01?3:2);
    track(input);dirty=true;
  };
  input.ondblclick=()=>set(key,val);
  input.oninput();
}
function set(k,val){$(k).value=val;$(k).oninput()}
slider('light','Exposure','Exposure',.32,1.85,1);
slider('light','Shafts','Light shafts',0,2.8,1);
slider('motion','SwimSpeed','Swim speed',0,2.2,1.1);
slider('lens','Aperture','Lens radius',0,.05,.003,.001);
slider('lens','Focus','Focus distance',.3,9,2.02);
slider('lens','SunRadius','Sun radius',0,.18,.04,.001);
for(const [category,rows] of Object.entries({
  Shell:[['ShellDome','Dome',.55,1.45],['ShellArea','Width',.68,1.28],['ShellLength','Length',.78,1.25]],
  Flippers:[['FlipperSize','Front size',.65,1.4],['FlipperCurve','Front curve',.4,1.7],['RearFlipperSize','Rear size',.6,1.45]],
  Head:[['SnoutShape','Snout',-.45,.55,0],['EyeSpacing','Eye spacing',.75,1.3],['EyeForward','Eye position',-.35,.35,0],['HeadSize','Head size',.75,1.3]],
  Scutes:[['VoronoiScale','Centre row width',.55,1.8],['VoronoiJitter','Irregularity',.15,1.35],['VoronoiDepth','Seam relief',.3,1.8]]
})){
  const h=document.createElement('h2');h.textContent=category;$('sliders').append(h);
  rows.forEach(([k,title,min,max,v=1])=>slider('sliders',k,title,min,max,v));
}
$('reset').onclick=()=>sculptNames.forEach(k=>set(k,initial[k]));
function focus(){
  const [a,p,d,x,y,z]=cam;
  set('Focus',d-(Math.abs(Math.sin(a))*.22-x*Math.sin(a)+(1.34-z)*Math.cos(a))*Math.cos(p)-(.345-y)*Math.sin(p));
}
function preset(name){
  view=name;cam=presets[name].slice();
  for(const btn of $('views').children)btn.setAttribute('aria-pressed',btn.textContent===name);
  $('reef').value=name==='Reef'?'1':'0';
  if(name==='Reef')$('fish').checked=false;else if(name==='Portrait')$('fish').checked=true;
  focus();dirty=true;
}
for(const name of Object.keys(presets)){
  const btn=document.createElement('button');btn.textContent=name;btn.onclick=()=>preset(name);$('views').append(btn);
}
preset('Portrait');set('Focus',2.02);
function tab(id){
  for(const btn of document.querySelectorAll('nav button')){
    const yes=id===btn.dataset.tab;btn.setAttribute('aria-pressed',yes);$(btn.dataset.tab).hidden=!yes;
  }
  document.querySelector('.scroll').scrollTop=0;
}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$('export').onclick=()=>{tab('render');if(innerWidth<=920)$('render').scrollIntoView({behavior:'smooth'})};
function toggle(){body.classList.toggle('clean');dirty=true}
$('fullscreen').onclick=$('exit').onclick=toggle;
$('compare').onclick=()=>{
  compare=!compare;body.classList.toggle('pair',compare);
  $('compare').setAttribute('aria-pressed',compare);$('syncRow').hidden=!compare;
  if(compare&&!programs.old)message('Compiling original shader…');
  dirty=true;
};
for(const id of ['sync','reef','fish','quality','resolution'])$(id).onchange=()=>dirty=true;
function play(yes){playing=yes;last=0;$('play').textContent=yes?'Ⅱ':'▶';$('play').setAttribute('aria-label',yes?'Pause':'Play')}
$('play').onclick=()=>play(!playing);
$('start').onclick=()=>{time=1.15;dirty=true;play(false)};
$('time').oninput=()=>{time=+$('time').value;play(false);dirty=true};
window.addEventListener('keydown',e=>{
  if(busy||e.altKey||e.metaKey||e.ctrlKey||/INPUT|SELECT/.test(e.target.tagName))return;
  if(e.key===' '){e.preventDefault();play(!playing)}
  if(e.key.toLowerCase()==='h'||(e.key==='Escape'&&body.classList.contains('clean')))toggle();
});
let drag=null;
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]};
canvas.onlostpointercapture=()=>drag=null;
canvas.onpointermove=e=>{
  if(!drag||busy)return;
  cam[0]-=(e.clientX-drag[0])*.0065;
  cam[1]=Math.max(-.48,Math.min(1.48,cam[1]+(e.clientY-drag[1])*.0055));
  drag=[e.clientX,e.clientY];dirty=true;focus();
};
canvas.ondblclick=()=>preset(view);
canvas.onwheel=e=>{
  e.preventDefault();cam[2]=Math.min(8,Math.max(1.66,cam[2]*Math.exp(.00085*e.deltaY)));focus();dirty=true;
};
window.onresize=()=>dirty=true;
// WebGL 2 full-screen triangle. No vertex attributes, meshes, sampled
// resources, render targets, history buffers or downloaded scene data.
function link(src){
  const p=gl.createProgram();
  function stage(type,code){
    const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(p,s);gl.deleteShader(s);
  }
  stage(gl.VERTEX_SHADER,`#version 300 es
out vec2 vUv;
void main(){vUv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(vUv*2.-1.,0.,1.);}`);
  stage(gl.FRAGMENT_SHADER,`#version 300 es
precision highp float;
precision highp int;
out vec4 outputColor;
#define varying in
#define gl_FragColor outputColor
`+src);
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const loc={};
  for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
    const {name}=gl.getActiveUniform(p,i);loc[name.slice(1)]=gl.getUniformLocation(p,name);
  }
  return {p,loc};
}
function resize(w,h){
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  if(gl.drawingBufferWidth!==w||gl.drawingBufferHeight!==h)throw Error('Frame too large for this device. Reduce resolution.');
}
function setup(old,x0,w,h,t,n=1,offline=false){
  const {p,loc:u}=old?(programs.old??=link(window.ORIGINAL)):programs.new;
  const [yaw,pitch,d,x,y,z,f]=old&&!$('sync').checked?presets.Reef:cam;
  gl.useProgram(p);gl.viewport(x0,0,w,h);
  gl.uniform3f(u.CamPos,x+d*Math.sin(yaw)*Math.cos(pitch),y+d*Math.sin(pitch),z+d*Math.cos(yaw)*Math.cos(pitch));
  gl.uniform3f(u.CamTarget,x,y,z);gl.uniform1f(u.CamFov,f);
  gl.uniform2f(u.Resolution,w,h);gl.uniform1f(u.Time,t);
  gl.uniform1i(u.Quality,offline?2:+$('quality').value);
  for(const key in controls)if(u[key])gl.uniform1f(u[key],old&&key!=='SwimSpeed'?initial[key]:controls[key]);
  if(!old){
    gl.uniform1i(u.Samples,n);gl.uniform1i(u.Reef,+$('reef').value);gl.uniform1i(u.Fish,+$('fish').checked);
  }
}
function paint(){
  let w=+$('resolution').value||Math.max(320,Math.round(canvas.clientWidth*devicePixelRatio/16)*16);
  if(compare)w=Math.max(320,Math.round(w/(+$('resolution').value?24:32))*16);
  const h=w*9/16;
  resize(w*(compare?2:1),h);
  if(compare){setup(true,0,w,h,time);gl.drawArrays(gl.TRIANGLES,0,3)}
  setup(false,compare?w:0,w,h,time);gl.drawArrays(gl.TRIANGLES,0,3);
  $('time').max=Math.max(30,Math.ceil(time/30)*30);
  $('time').value=time;track($('time'));$('stamp').value=time.toFixed(2)+' s';
  if(!loading.hidden)message('');
  dirty=false;
}
function loop(now){
  if(!busy&&!document.hidden&&(playing||dirty)){
    if(playing&&last)time+=Math.min(.25,(now-last)/1000);
    try{paint()}catch(e){message(e.message);console.error(e);play(false);dirty=false}
    frames++;
    if(now-statTime>1100||!playing){
      $('live').textContent=canvas.width+' × '+canvas.height+'   /   '+(playing?(1000*frames/(now-statTime)).toFixed(1)+' FPS':'PAUSED');
      frames=0;statTime=now;
    }
  }
  last=now;requestAnimationFrame(loop);
}
// Native export. Scissor strips share full-frame coordinates so there
// are no changes to pixel seeds, focus or lighting at tile boundaries.
function hint(){
  const type=$('format').value,n=+$('samples').value;
  $('movie').hidden=type==='png';
  $('save').textContent='Render '+type.toUpperCase();
  $('hint').textContent='Exports the Pelagic view at high raymarch quality. '+(n===1?'Choose 4 or more samples for lens blur and soft sunlight.':'Lens effects apply to export. More samples reduce grain and increase render time.');
}
$('samples').onchange=$('format').onchange=hint;hint();
function saveFile(blob,type){
  if(!blob)throw Error('The browser could not encode this frame.');
  if(remain)URL.revokeObjectURL(remain);
  const a=$('again');a.href=remain=URL.createObjectURL(blob);a.download='Pelagic-'+time.toFixed(2)+'.'+type;
  a.hidden=false;a.click();$('message').textContent='Ready · '+(blob.size/1048576).toFixed(2)+' MB';
}
function check(){
  if(cancel)throw Error('Cancelled.');
  if(gl.isContextLost())throw Error('Graphics context lost. Reload and reduce resolution.');
}
async function renderFrame(w,h,n,t,index,total){
  setup(false,0,w,h,t,n,true);
  const rows=Math.max(1,Math.min(h,Math.floor(280000/(w*n))));
  gl.enable(gl.SCISSOR_TEST);
  for(let y=0;y<h;y+=rows){
    check();gl.scissor(0,y,w,Math.min(rows,h-y));gl.drawArrays(gl.TRIANGLES,0,3);
    gl.flush();
    const done=Math.min(1,(y+rows)/h);
    bar.value=(index+done)/total;
    $('info').textContent='Frame '+(index+1)+' / '+total+' · '+Math.floor(bar.value*100)+'%';
    if(y+rows<h||index%2===0)await sleep(0);
  }
  gl.disable(gl.SCISSOR_TEST);
  check();
  if(gl.getError()!==gl.NO_ERROR)throw Error('GPU render error. Try a smaller frame size.');
}
async function record(w,h,n,type){
  if(!window.VideoEncoder||!window.VideoFrame)throw Error('This browser lacks WebCodecs. Try a recent desktop Chrome or Edge.');
  const fps=+$('fps').value,frames=Math.round(+$('seconds').value*fps),mp4=type==='mp4';
  if(!$('seconds').checkValidity()||!frames)throw Error('Choose 1 to 120 seconds.');
  const cfg={width:w,height:h,framerate:fps,bitrate:Math.min(70000000,Math.max(4500000,w*h*fps*.29))|0,
    codec:mp4?(w>1920?'avc1.640034':'avc1.64002a'):'vp09.00.51.08'};
  if(mp4)cfg.avc={format:'avc'};
  if(!(await VideoEncoder.isConfigSupported(cfg)).supported)throw Error('Unsupported encoder settings. Try WebM at 720p, 24 fps.');
  const lib=mp4?Mp4Muxer:WebMMuxer;
  const mux=new lib.Muxer({target:new lib.ArrayBufferTarget(),video:{codec:mp4?'avc':'V_VP9',width:w,height:h,frameRate:fps},...(mp4?{fastStart:'in-memory'}:{})});
  let err;
  const enc=new VideoEncoder({output:(data,meta)=>{try{mux.addVideoChunk(data,meta)}catch(e){err=e}},error:e=>err=e});
  try{
    enc.configure(cfg);
    for(let i=0;i<frames;i++){
      await renderFrame(w,h,n,time+i/fps,i,frames);
      if(err)throw err;
      const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});
      try{enc.encode(frame,{keyFrame:i%(2*fps)===0})}finally{frame.close()}
      while(enc.encodeQueueSize>3){check();if(err)throw err;await sleep(8)}
    }
    await enc.flush();if(err)throw err;check();mux.finalize();
    saveFile(new Blob([mux.target.buffer],{type:'video/'+type}),type);
  }finally{if(enc.state!=='closed')enc.close()}
}
$('cancel').onclick=()=>cancel=true;
dialog.oncancel=e=>{e.preventDefault();cancel=true};
$('save').onclick=async()=>{
  if(busy||!programs.new)return;
  busy=true;cancel=false;$('again').hidden=true;$('message').textContent='';
  const w=+$('size').value,h=w*9/16,n=+$('samples').value,type=$('format').value;
  bar.value=0;$('info').textContent='Preparing…';dialog.showModal();
  try{
    await sleep(30);resize(w,h);
    if(type==='png'){
      await renderFrame(w,h,n,time,0,1);
      const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));check();saveFile(blob,'png');
    }else await record(w,h,n,type);
  }catch(e){$('message').textContent=e.message}
  finally{gl.disable(gl.SCISSOR_TEST);dialog.close();dirty=true;last=0;busy=false}
};
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();play(false);message('Graphics context lost. Reload the page to restart.');dirty=false});
try{
  gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  if(!gl)throw Error('WebGL 2 is unavailable. Enable graphics acceleration and reload.');
  programs.new=link(window.PELAGIC);
  requestAnimationFrame(loop);
}catch(e){message(e.message);console.error(e)}
})();
