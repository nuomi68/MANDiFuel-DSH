// Observe only owned workbench surfaces. Never enter the native DSH iframe.
const box=element=>{const r=element?.getBoundingClientRect();return{x:Math.round(r?.x||0),y:Math.round(r?.y||0),width:Math.round(r?.width||0),height:Math.round(r?.height||0)};};
const visible=element=>!!element&&!element.closest('[hidden]')&&element.getBoundingClientRect().width>0&&element.getBoundingClientRect().height>0;
function coverage(element){
 const r=element.getBoundingClientRect(),inViewport=r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth,covered=new Set();
 if(visible(element)&&inViewport)for(const f of [.25,.5,.75]){
  const x=Math.max(1,Math.min(innerWidth-1,r.left+r.width*f)),y=Math.max(1,Math.min(innerHeight-1,r.top+r.height*f)),top=document.elementFromPoint(x,y);
  if(!top||element.contains(top)||top.contains(element))continue;
  const owner=top.closest('[data-ui-node]');if(owner)covered.add(owner.dataset.uiNode);else if(top.closest('#drawer'))covered.add('settings-drawer');
 }
 return{inViewport,coveredBy:[...covered].slice(0,3)};
}
const footprintCache=new WeakMap();
function modelFootprint(canvas){
 if(!canvas?.dataset.drawRevision)return null;
 const previous=footprintCache.get(canvas);
 if(previous?.revision===canvas.dataset.drawRevision)return previous.rows;
 const preview=previous?.preview||document.createElement('canvas');
 if(!previous){preview.width=48;preview.height=24;}
 try{
  const ctx=preview.getContext('2d',{willReadFrequently:true});
  ctx.clearRect(0,0,48,24);ctx.imageSmoothingQuality='high';ctx.drawImage(canvas,0,0,48,24);
  const rgba=ctx.getImageData(0,0,48,24).data,rows=[];
  for(let y=0;y<24;y++){
   let row='';
   for(let x=0;x<48;x++){const alpha=rgba[(y*48+x)*4+3];row+=alpha===0?'.':alpha<128?'+':'#';}
   rows.push(row);
  }
  footprintCache.set(canvas,{revision:canvas.dataset.drawRevision,preview,rows});
  return rows;
 }catch{return null;}
}
export function captureFrontendState({task,state,adaptive,style,modelReady=true}){
 const nodes=[...(adaptive?.nodes?.values()||[])].slice(0,64).map(entry=>({id:entry.node.id,type:entry.node.type,visible:visible(entry.element),rect:box(entry.element),...coverage(entry.element),...(entry.activeTab?{activeTab:entry.activeTab}:{}),...(entry.node.type==='table'?{table:{query:(entry.query||'').slice(0,200),page:entry.page||0,rows:Math.min(20000,entry.table?.rows?.length||0),sort:entry.sort||null}}:{}),...(entry.interaction?{chart:{viewport:entry.interaction.viewport,hiddenSeries:entry.interaction.hiddenSeries}}:{})}));
 for(const node of nodes){
  const record=adaptive.nodes.get(node.id)?.probe;
  if(record&&!adaptive.nodes.get(node.id).error){
   const {view,field,unit,timeUnit,valueUnit,x:time,value,cell,targetRadius,sampleRadius,sampleX,sampleY,sampleZ}=record;
   node.probe={view,field,unit,timeUnit,valueUnit,time,value,cell,targetRadius,sampleRadius,sampleX,sampleY,sampleZ};
  }
 }
 const slot=id=>{const element=document.querySelector(id);return{visible:visible(element),rect:box(element)};};
 const selection=Object.fromEntries(['run','panel','field','view','frame'].map(k=>[k,state[k]??null]));selection.settingsOpen=document.querySelector('#drawer')?.open===true&&document.querySelector('#drawer')?.dataset.view==='settings';
 const fieldAvailable=modelReady&&!document.querySelector('#model-stage')?.classList.contains('mesh-preview');
 if(!fieldAvailable){selection.field=null;selection.frame=null;}
 if(fieldAvailable&&Number.isFinite(adaptive?.context?.time)){selection.time=adaptive.context.time;selection.timeUnit=adaptive.context.timeUnit||null;}
 const display=Object.fromEntries(['mesh','extrema','cut','cutAngle','cameraView','aspectMode','displayMode','sliceAxis','slicePosition','compare','compareField','scale','colorMin','colorMax'].map(k=>[k,state[k]??null]));if(style)display.appearance=style;
 const mapping=document.querySelector('#model-canvas')?.dataset.fieldMapping;if(mapping)display.fieldMapping=JSON.parse(mapping);
 const overlay=document.querySelector('.extrema-overlay[data-for="model-canvas"]');
 if(fieldAvailable&&overlay&&!overlay.hidden){
  const samples=JSON.parse(overlay.dataset.markers||'[]').filter(m=>m.kind==='boundaryProbe');
  if(samples.length)display.boundarySamples=samples.slice(0,12).map(({patch,field,value,unit,sourceFace,sourcePoint})=>({patch,field,value,unit,face:sourceFace,centre:sourcePoint}));
 }
 const stage=document.querySelector('#model-stage'),model={visible:visible(stage),ready:modelReady&&!!stage&&!stage.classList.contains('unready')&&document.querySelector('#viewer-error')?.hidden!==false,kind:stage?.classList.contains('unready')?'pending':stage?.classList.contains('mesh-preview')?'mesh':'fields',view:state.view||null,field:fieldAvailable?state.field||null:null};
 if(model.ready&&model.visible){const footprint=modelFootprint(document.querySelector('#model-canvas'));if(footprint)display.canvasFootprint=footprint;}
 return{model,pickedPoint:state.pickedPoint||null,revision:task.presentation?.uiRevision||0,presentationVersion:task.presentationVersion||0,interactionRevision:task.presentation?.interactionRevision||0,ready:!adaptive?.document||adaptive.ready,panels:nodes.map(n=>n.id),errors:[...(adaptive?.nodes?.values()||[])].filter(e=>e.error||e.visibilityError).map(e=>({id:e.node.id,message:e.error||e.visibilityError})),viewport:{width:window.innerWidth,height:window.innerHeight,dpr:window.devicePixelRatio,scrollX:window.scrollX,scrollY:window.scrollY},slots:{main:slot('.model-column'),aside:slot('#adaptive-aside'),settings:slot('#drawer'),model:slot('#model-stage'),conversation:slot('#conversation-column')},nodes,selection,parameters:{...state.parameters},display};
}

export class FrontendStateObserver{
 constructor({context,send}){
  this.context=context;this.send=send;this.timer=null;
  const schedule=()=>this.schedule();
  for(const event of ['click','input','change','pointerup','wheel','keyup'])document.addEventListener(event,schedule,{passive:true});
  window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,{passive:true});
  this.heartbeat=setInterval(()=>this.schedule(),5000);
 }
 schedule(){if(this.timer)return;this.timer=setTimeout(()=>{this.timer=null;try{const c=this.context();if(c?.task)void this.send(c.task.id,captureFrontendState(c));}catch{/* Rendering errors are reported by the existing viewer path. */}},120);}
}
