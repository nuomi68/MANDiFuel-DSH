// The card owns only its task-scoped draft. The presenter owns the saved request.
export function mountLayoutRequest(host,submit){
 const toggle=host.querySelector('.layout-toggle'),form=host.querySelector('form');
 const input=form.querySelector('textarea'),button=form.querySelector('button');
 const status=host.querySelector('.layout-status'),feedback=form.querySelector('.layout-feedback');
 const labels={queued:'已收到',running:'正在调整',waiting:'等待更新',data:'等待计算数据',idle:'已更新',warning:'待确认',error:'未完成',superseded:'已有更新的要求'};
 const pending=new Map(),errors=new Map();
 let task=null;
 const key=id=>'layout-draft:'+id;
 function expand(open,focus=false){
  toggle.setAttribute('aria-expanded',String(open));form.hidden=!open;
  if(focus)(open?input:toggle).focus();
 }
 function render(){
  const id=task?.id,request=task?.layoutRequest,busy=pending.has(id);
  host.hidden=!id||task.draft;
  const label=busy?'正在提交':(labels[request?.state]||'');
  if(status.textContent!==label)status.textContent=label;
  input.readOnly=busy;
  const accepted=request?.text===input.value.trim()&&['queued','running','waiting','data','idle'].includes(request.state);
  button.disabled=busy||accepted||!input.value.trim();
  button.textContent=accepted?'已提交':'提交调整';
  const note=errors.get(id)||request?.note||'';
  if(feedback.textContent!==note)feedback.textContent=note;
 }
 toggle.addEventListener('click',()=>{
  if(form.hidden&&!input.value&&task?.layoutRequest)input.value=task.layoutRequest.text;
  expand(form.hidden,true);render();
 });
 form.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.key==='Escape'){event.preventDefault();expand(false,true);}
  if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!button.disabled){event.preventDefault();form.requestSubmit();}
 });
 input.addEventListener('input',()=>{
  if(!task)return;
  errors.delete(task.id);
  sessionStorage.setItem(key(task.id),input.value);render();
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const text=input.value.trim(),id=task?.id;if(!id||!text||pending.has(id))return;
  // Reuse the nonce on retry after a lost response, including after refresh.
  const attemptKey=key(id)+':attempt';
  const previous=JSON.parse(sessionStorage.getItem(attemptKey)||'null');
  const baseRevision=task.layoutRequest?.revision||0;
  const attempt=previous?.text===text&&(previous.baseRevision===baseRevision||previous.id===task.layoutRequest?.id)
   ?previous:{id:crypto.randomUUID(),text,baseRevision};
  sessionStorage.setItem(attemptKey,JSON.stringify(attempt));
  pending.set(id,attempt);errors.delete(id);render();
  try{
   await submit(id,attempt);
   sessionStorage.removeItem(key(id));sessionStorage.removeItem(attemptKey);
   if(task?.id===id){input.value='';expand(false,!form.hidden&&host.contains(document.activeElement));}
  }catch(error){errors.set(id,error.message);if(task?.id===id)expand(true);}
  finally{pending.delete(id);render();}
 });
 return next=>{
  if(next?.id!==task?.id){
   expand(false);input.value=next?sessionStorage.getItem(key(next.id))||'':'';
  }
  task=next;render();
 };
}
