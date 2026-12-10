const $=id=>document.getElementById(id),LIMIT=1024*1024,IMAGE_LIMIT=16*LIMIT;
const publishedPath=name=>'delivery/downloads/'+name;

function tabularPreview(text,delimiter){
 const table=document.createElement('table');
 let row=[],value='',quoted=false,count=0,clipped=false;
 function appendRow(){
  row.push(value);value='';
  if(count>=201){clipped=true;return;}
  const tr=table.insertRow();
  for(const cell of row.slice(0,64)){const td=document.createElement(count?'td':'th');td.textContent=cell;tr.append(td);}
  if(row.length>64)clipped=true;
  count++;row=[];
 }
 for(let i=0;i<text.length&&!clipped;i++){
  const c=text[i];
  if(c==='"'){
   if(quoted&&text[i+1]==='"'){value+='"';i++;}
   else quoted=!quoted;
  }else if(!quoted&&c===delimiter){row.push(value);value='';}
  else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;appendRow();}
  else value+=c;
 }
 if(!clipped&&(value||row.length))appendRow();
 const box=document.createDocumentFragment();box.append(table);
 if(clipped){const hint=document.createElement('p');hint.textContent='显示前 200 行、最多 64 列，完整数据可下载。';box.append(hint);}
 return box;
}
export class DeliveryBrowser{
 constructor(panel){this.panel=panel;this.task=null;this.rows=[];this.loaded=null;this.request=null;this.preview=null;this.generation=0;this.previewGeneration=0;this.selected=null;this.expanded=new Map();this.selectedByTask=new Map();this.folderOpen=new Map();this.search='';this.tree=$('delivery-tree');this.content=$('delivery-content');this.rich=$('delivery-rich');this.bindConversation();
  panel.addEventListener('toggle',()=>{if(!this.task)return;this.expanded.set(this.task.id,panel.open);if(panel.open){if(this.loaded===this.version()&&this.selected)this.select(this.selected,{reuse:true});else this.refresh();}else this.cancel();});$('delivery-search').addEventListener('input',e=>{this.search=e.target.value;this.renderTree();});this.tree.addEventListener('click',e=>{const file=e.target.closest('[data-file]');if(file)this.select(file.dataset.file);});$('delivery-refresh').addEventListener('click',()=>this.refresh(true));window.addEventListener('pagehide',()=>this.cancel());
 }
 cancel(){this.request?.abort();this.preview?.abort();this.request=null;this.preview=null;this.generation++;this.previewGeneration++;this.panel.setAttribute('aria-busy','false');this.content.setAttribute('aria-busy','false');}
 version(task=this.task){return task?`${task.id}:${task.deliveryVersion||0}:${task.inputCount||0}:${task.fileCount||0}:${JSON.stringify(task.downloads||[])}`:null;}
 resetRich(){this.rich.replaceChildren();this.rich.hidden=true;this.content.hidden=false;if(this.objectUrl){URL.revokeObjectURL(this.objectUrl);this.objectUrl=null;}}
 showRich(node){this.content.hidden=true;this.rich.replaceChildren(node);this.rich.hidden=false;this.rich.scrollTop=0;this.rich.scrollLeft=0;}
 bindConversation(){
  const frame=$('native-dsh');
  const bind=()=>{
   const doc=frame?.contentDocument;if(!doc||this.linkDoc===doc)return;this.linkDoc=doc;
   doc.addEventListener('click',event=>{
    if(event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
    const a=event.target.closest?.('a[href]');if(!a||!this.task)return;
    const url=new URL(a.href,location.href),path=url.searchParams.get('path');
    if(url.origin!==location.origin||url.pathname!=='/workbench/api/tasks/'+this.task.id+'/file'||!path||!(this.task.downloads||[]).some(n=>publishedPath(n)===path))return;
    event.preventDefault();event.stopPropagation();this.pendingPath=path;this.panel.open=true;
    if(this.rows.some(f=>f.path===path)){this.pendingPath=null;this.select(path);}else this.refresh(true);
    this.panel.scrollIntoView({block:'start'});
   },true);
  };
  frame?.addEventListener('load',bind);bind();
 }
 setTask(task){const changed=task?.id!==this.task?.id;this.task=task;this.panel.hidden=!task;if(!task){this.cancel();this.panel.open=false;return;}$('delivery-count').textContent=String(this.loaded===this.version(task)?this.rows.length:new Set([...(task.downloads||[]).map(publishedPath)]).size+(task.artifactCount??((task.inputCount||0)+(task.fileCount||0))));
  if(changed){this.cancel();this.loaded=null;this.rows=[];this.selected=null;this.pendingPath=null;this.search='';this.folderOpen=new Map();$('delivery-search').value='';this.tree.replaceChildren();this.clear('选择左侧文件查看');this.panel.open=this.expanded.has(task.id)?this.expanded.get(task.id):!task.modelReady&&task.status==='completed'&&!!(task.inputCount||task.fileCount);}
  if(this.panel.open&&this.loaded!==this.version())this.refresh();
 }
 clear(message){this.resetRich();this.content.value=message;$('delivery-path').textContent='';$('delivery-path').title='';$('delivery-size').textContent='';$('delivery-download').hidden=true;}
 async refresh(force=false){if(!this.task||!this.panel.open||this.request||!force&&this.loaded===this.version())return;const id=this.task.id,key=this.version(),controller=new AbortController(),generation=++this.generation;this.request=controller;this.panel.setAttribute('aria-busy','true');if(!this.rows.length)this.tree.textContent='正在读取文件目录…';
  try{const r=await fetch(`/workbench/api/tasks/${encodeURIComponent(id)}`,{credentials:'same-origin',signal:controller.signal});if(!r.ok)throw new Error('文件目录暂时无法读取');const snapshot=await r.json();if(generation!==this.generation||this.task?.id!==id||!this.panel.open)return;const published=(snapshot.task?.downloads||[]).map(name=>({name,path:publishedPath(name),group:'published',groupLabel:'报告与数据'}));const seen=new Set(published.map(f=>f.path)),rows=[...published];for(const [group,label]of[['files','交付结果'],['inputs','输入卡']])for(const file of snapshot[group]||[]){if(seen.has(file.path))continue;seen.add(file.path);rows.push({...file,group,groupLabel:label});}this.rows=rows;this.loaded=key;$('delivery-count').textContent=String(rows.length);const remembered=this.pendingPath||this.selected||this.selectedByTask.get(id);const previous=remembered&&rows.find(f=>f.path===remembered),preferred=previous||published.find(f=>/\.md$/i.test(f.name))||published[0]||rows.find(f=>f.group==='files'&&/\.(md|txt|csv)$/i.test(f.path))||rows.find(f=>f.group==='files')||rows[0];this.pendingPath=null;this.selected=preferred?.path||null;this.renderTree();if(preferred)await this.select(preferred.path,{reuse:!force});else this.clear('尚无交付文件');}
  catch(error){if(error.name==='AbortError'||generation!==this.generation)return;this.tree.textContent=error.message||'文件目录读取失败';this.clear('文件目录暂时无法读取，可点击刷新重试');}
  finally{if(generation===this.generation){this.request=null;this.panel.setAttribute('aria-busy','false');if(this.panel.open&&this.loaded===key&&key!==this.version())setTimeout(()=>this.refresh(),150);}}
 }
 renderTree(){this.tree.replaceChildren();const query=this.search.trim().toLocaleLowerCase(),rows=this.rows.filter(f=>!query||f.path.toLocaleLowerCase().includes(query));if(!rows.length){this.tree.textContent=this.rows.length?'没有匹配文件':'尚无交付文件';return;}
  const roots=new Map();for(const file of rows){if(!roots.has(file.group))roots.set(file.group,{name:file.groupLabel,key:file.group+':',children:new Map()});let node=roots.get(file.group);const parts=file.group==='published'?[file.name]:file.path.split('/');for(let i=0;i<parts.length;i++){const name=parts[i],key=file.group+':'+parts.slice(0,i+1).join('/');if(!node.children.has(name))node.children.set(name,{name,key,children:new Map()});node=node.children.get(name);if(i===parts.length-1)node.file=file;}}
  const make=node=>{if(node.file){const button=document.createElement('button');button.type='button';button.className='delivery-file';button.dataset.file=node.file.path;button.textContent=node.name;button.title=node.file.path;button.setAttribute('aria-current',String(node.file.path===this.selected));return button;}const folder=document.createElement('details');folder.className='delivery-folder';const isRoot=node.key.endsWith(':'),containsSelected=!!this.selected&&this.rows.some(f=>f.path===this.selected&&f.group===node.key.split(':')[0]&&(isRoot||f.path.startsWith(node.key.slice(node.key.indexOf(':')+1)+'/')));folder.open=!!query||containsSelected||(this.folderOpen.has(node.key)?this.folderOpen.get(node.key):isRoot);const summary=document.createElement('summary');summary.textContent=node.name;summary.title=node.name;folder.append(summary);const contents=document.createElement('div');contents.className='delivery-folder-children';for(const child of [...node.children.values()].sort((a,b)=>Number(!!a.file)-Number(!!b.file)||a.name.localeCompare(b.name,'zh-CN',{numeric:true})))contents.append(make(child));folder.append(contents);folder.addEventListener('toggle',()=>this.folderOpen.set(node.key,folder.open));return folder;};for(const root of roots.values())this.tree.append(make(root));
 }
 async select(path,{reuse=false}={}){const file=this.rows.find(f=>f.path===path);if(!file||!this.task)return;const id=this.task.id,key=`${id}:${path}:${file.modifiedNs||file.bytes}`;this.selected=path;this.selectedByTask.set(id,path);for(const button of this.tree.querySelectorAll('[data-file]'))button.setAttribute('aria-current',String(button.dataset.file===path));if(reuse&&this.previewKey===key)return;this.preview?.abort();const controller=new AbortController(),generation=++this.previewGeneration;this.preview=controller;this.previewKey=null;this.resetRich();this.content.value='正在读取…';this.content.setAttribute('aria-busy','true');$('delivery-path').textContent=path;$('delivery-path').title=path;$('delivery-size').textContent=file.bytes==null?'':file.bytes>=1024*1024?`${(file.bytes/1024/1024).toFixed(1)} MB`:`${(file.bytes/1024).toFixed(1)} KB`;const url=`/workbench/api/tasks/${encodeURIComponent(id)}/file?path=${encodeURIComponent(path)}`;$('delivery-download').href=url;$('delivery-download').hidden=false;
  const current=()=>generation===this.previewGeneration&&this.task?.id===id&&this.selected===path&&this.panel.open;
  const mime={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'}[path.split('.').pop().toLowerCase()];
  const limit=mime?IMAGE_LIMIT:LIMIT;
  try{if(file.bytes>limit){this.content.value='文件较大，请下载查看。';this.previewKey=key;return;}const r=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(!r.ok)throw new Error('文件暂时无法读取');if(!current())return;
   const length=Number(r.headers.get('Content-Length'));if(length>0)$('delivery-size').textContent=(length/1024).toFixed(1)+' KB';
   if(length>limit){await r.body?.cancel();this.content.value='文件较大，请下载查看。';return;}
   const reader=r.body.getReader(),chunks=[];let total=0;for(;;){const next=await reader.read();if(next.done)break;total+=next.value.length;if(total>limit){await reader.cancel();if(current())this.content.value='文件较大，请下载查看。';return;}chunks.push(next.value);}if(!current())return;const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}if(mime){this.objectUrl=URL.createObjectURL(new Blob([bytes],{type:mime}));const img=document.createElement('img');img.alt=file.name||path;img.src=this.objectUrl;this.showRich(img);this.previewKey=key;return;}
   let text;try{text=bytes.includes(0)?null:new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{text=null;}if(text!==null&&/\.(csv|tsv)$/i.test(path)){this.showRich(tabularPreview(text,/\.tsv$/i.test(path)?'\t':','));this.previewKey=key;return;}
   this.content.value=text===null?'此文件为二进制内容，请下载查看。':text;this.content.scrollTop=0;this.content.scrollLeft=0;this.previewKey=key;}
  catch(error){if(error.name!=='AbortError'&&current())this.content.value=error.message||'文件读取失败';}
  finally{if(generation===this.previewGeneration){this.preview=null;this.content.setAttribute('aria-busy','false');}}
 }
}
