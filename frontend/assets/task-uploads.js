// The selected DSH conversation determines where files are stored.
export class TaskUploads {
 constructor(getTarget) {
  this.target=getTarget;this.id=null;
  this.input=document.getElementById('reference-files');
  this.button=document.getElementById('upload-reference');
  this.summary=document.getElementById('reference-count');
  this.status=document.getElementById('reference-status');
  this.list=document.getElementById('reference-list');
  this.button.addEventListener('click',()=>{
   const target=this.target();if(!target||this.busy)return;
   this.pickedTask=target.id;this.input.click();
  });
  this.input.addEventListener('change',()=>{
   const files=Array.from(this.input.files);this.input.value='';
   if(files.length)this.send(files);
  });
  this.summary.addEventListener('click',()=>{
   this.list.hidden=!this.list.hidden;
   this.summary.setAttribute('aria-expanded',String(!this.list.hidden));
  });
 }
 render(files) {
  this.list.replaceChildren();
  for(const file of files){
   const li=document.createElement('li');li.textContent=file.name;this.list.append(li);
  }
  this.summary.textContent=files.length+' 份资料';
  this.summary.hidden=!files.length;
 }
 async refresh(force=false){
  const target=this.enabled?this.target():null,id=target?.id||null;
  this.button.disabled=!target||!!this.busy;
  if(this.id===id&&!force)return;
  if(this.id!==id){
   this.id=id;this.status.textContent='';this.render([]);
   this.list.hidden=true;this.summary.setAttribute('aria-expanded','false');
  }
  const seq=this.seq=(this.seq||0)+1;
  if(!id)return;
  try{
   const r=await fetch('/workbench/api/tasks/'+id+'/uploads',{cache:'no-store'});
   if(!r.ok)throw Error();
   const files=await r.json();
   if(seq===this.seq&&this.id===id)this.render(files);
  }catch{if(seq===this.seq)this.status.textContent='资料列表读取失败';}
 }
 async send(files){
  const target=this.target();
  if(!target||target.id!==this.pickedTask){this.status.textContent='当前任务已切换，请重新选择文件';return;}
  this.busy=true;this.button.disabled=true;const failures=[];let uploaded=0;
  for(const file of files){
   if(this.target()?.id!==target.id)break;
   this.status.textContent='正在读取 '+file.name;
   try{
    if(!file.size||file.size>10485760)throw Error('文件为空或超过 10 MB');
    const r=await fetch('/workbench/api/tasks/'+target.id+'/uploads',{method:'POST',
     headers:{'X-Workbench-Token':target.token,'X-Upload-Name':encodeURIComponent(file.name),'Content-Type':'application/octet-stream'},body:file});
    if(!r.ok){const e=await r.json().catch(()=>({}));throw Error(e.error||'上传失败');}
    uploaded++;
   }catch(e){failures.push(file.name+'：'+e.message);}
  }
  this.busy=false;await this.refresh(true);
  if(this.target()?.id===target.id)this.status.textContent=failures.length?failures.join('；'):(uploaded===1?files[0].name+' 已就绪':uploaded+' 份资料已就绪');
 }
}
