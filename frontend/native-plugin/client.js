window.__ModuleLoader__.load({
 id:'mandifuel-native-workbench',
 factory:()=>({
  name:'mandifuel-native-workbench',inject:['sessions'],
  apply(ctx){
   if(window.parent!==window)ctx.effect(()=>{
    // Target the native frame's public DOM markers, not generated CSS hashes.
    // Keep details and overlays mounted; only the navigation track disappears.
    const style=document.createElement('style');
    style.textContent='[data-mandifuel-embedded-frame] > :first-child{visibility:hidden!important;pointer-events:none!important;border:0!important}[data-mandifuel-embedded-frame] > [data-side="sidebar"]{display:none!important}';
    document.head.append(style);
    const frames=new Map();
    const update=()=>{for(const overlay of document.querySelectorAll('[data-shell-overlay]')){
     const frame=overlay.parentElement;if(!frame?.style.gridTemplateColumns)continue;
     if(!frames.has(frame)){frames.set(frame,frame.style.gridTemplateColumns);frame.setAttribute('data-mandifuel-embedded-frame','');}
     const columns=frame.style.gridTemplateColumns;
     const hidden=columns.replace(/^\s*[\d.]+px\s+/, '0px ');
     if(columns!==hidden){frames.set(frame,columns);frame.style.setProperty('grid-template-columns',hidden,'important');}
    }};
    const observer=new MutationObserver(update);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['style']});update();
    return()=>{observer.disconnect();style.remove();for(const [frame,columns]of frames){frame.removeAttribute('data-mandifuel-embedded-frame');frame.style.gridTemplateColumns=columns;}};
   });
   if(window.parent!==window)ctx.effect(()=>{
    let entry=null,frame=0;
    const kind='assistant-step';
    const selector='[data-chat-flow-kind="assistant-step"] :is(p,li,td,th,figcaption)';
    let lastWindow,lastEntry,labelsByStep=new Map();
    function readLabels(session){
     const snapshot=ctx.sessions.binding(session)?.eventSource.getSnapshot();
     if(snapshot===lastWindow&&entry===lastEntry)return;
     lastWindow=snapshot;lastEntry=entry;labelsByStep=new Map();
     const endpoint='/workbench/api/tasks/'+entry.task+'/file';
     for(const {event} of snapshot?.entries||[]){
      if(event.type!=='assistant/message')continue;
      const {turn,step,message}=event.data;
      const labels=new Map();
      for(const block of message?.content||[]){
       if(block.type!=='text')continue;
       for(const match of block.text.matchAll(/\[([^\]\n]+)\]\(([^)\s]+)\)/g)){
        let url;try{url=new URL(match[2],location.origin);}catch{continue;}
        if(url.origin!==location.origin||url.pathname!==endpoint)continue;
        const path=url.searchParams.get('path')||'',name=path.split('/').pop();
        if(path!=='delivery/downloads/'+name||!entry.names.has(name))continue;
        const label=match[1].replace(/^`([^`]+)`$/,'$1');
        labels.set(label,!labels.has(label)||labels.get(label)===name?name:null);
       }
      }
      if(labels.size)labelsByStep.set(kind.length+':'+kind+turn+':'+step,labels);
     }
    }
    function fileAnchor(name,label){
     const a=document.createElement('a');
     a.dataset.publishedTask=entry.task;
     a.href='/workbench/api/tasks/'+entry.task+'/file?path='+encodeURIComponent('delivery/downloads/'+name);
     a.download=name;a.textContent=label;
     return a;
    }
    function linkText(node,labels){
     const text=node.data;
     if(!entry.pattern||!text||node.parentElement.closest('a,pre,button,textarea,[contenteditable=true]'))return;
     const target=labels?.get(text);
     if(target){node.replaceWith(fileAnchor(target,text));return;}
     const matches=[...text.matchAll(entry.pattern)];
     if(!matches.length)return;
     const fragment=document.createDocumentFragment();
     let offset=0;
     for(const match of matches){
      const before=text[match.index-1]||'',after=text.slice(match.index+match[0].length,match.index+match[0].length+2);
      if(/[A-Za-z0-9_./-]/.test(before)||/^(?:[A-Za-z0-9_/-]|\.[A-Za-z0-9_])/.test(after))continue;
      const name=match[0];
      fragment.append(text.slice(offset,match.index),fileAnchor(name,name));
      offset=match.index+name.length;
     }
     if(offset){fragment.append(text.slice(offset));node.replaceWith(fragment);}
    }
    function update(){
     frame=0;
     const session=ctx.sessions.list.getSnapshot().current,active=entry?.sessions.includes(session);
     for(const a of document.querySelectorAll('a[data-published-task]')){
      if(!active||a.dataset.publishedTask!==entry.task||!entry.names.has(a.download))a.replaceWith(a.textContent);
     }
     if(active&&entry.pattern){
      readLabels(session);
      for(const el of document.querySelectorAll(selector)){
       const step=el.closest('[data-chat-flow-key]')?.dataset.chatFlowKey;
       const labels=labelsByStep.get(step);
       const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
       const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
       for(const node of nodes)if(node.isConnected)linkText(node,labels);
      }
     }
     for(const code of document.querySelectorAll('li code,p code,td code')){
      if(code.closest('pre,a'))continue;
      const prior=code.querySelector('a[data-result-path]');
      const path=prior?.dataset.resultPath||code.textContent.trim();
      if(!active||!entry.paths.has(path)){
       if(prior)code.textContent=path;
       continue;
      }
      const url='/workbench/api/tasks/'+entry.task+'/file?path='+encodeURIComponent(path);
      if(prior?.getAttribute('href')===url)continue;
      const a=document.createElement('a');a.dataset.resultPath=path;a.href=url;
      a.download=path.split('/').pop();a.textContent=a.download;a.title='下载 '+a.download;
      code.replaceChildren(a);
     }
    }
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
    const receive=e=>{
     const m=e.data;
     if(e.origin!==location.origin||e.source!==window.parent||m?.type!=='mandifuel-result-links')return;
     const names=new Set(m.downloads||[]);
     const escaped=[...names].sort((a,b)=>b.length-a.length).map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
     const pattern=escaped.length?new RegExp(escaped.join('|'),'gu'):null;
     entry={task:m.task,sessions:m.sessions,paths:new Set(m.files),names,pattern};schedule();
    };
    const observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    window.addEventListener('message',receive);
    const unsub=ctx.sessions.list.subscribe(schedule);
    return()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('message',receive);unsub?.();};
   });
   const send=()=>{const state=ctx.sessions.list.getSnapshot(),entry=state.byId[state.current];if(window.parent!==window)window.parent.postMessage({type:'mandifuel-native-selected',sessionId:state.current||null,title:entry?.projectionValues?.title||null,running:!!entry?.running},location.origin);};
   const select=async event=>{if(event.origin!==location.origin||event.source!==window.parent)return;if(event.data?.type==='mandifuel-native-ping'){window.parent.postMessage({type:'mandifuel-native-ready'},location.origin);return;}if(event.data?.type!=='mandifuel-native-select')return;try{await ctx.sessions.refresh();try{ctx.sessions.open(event.data.sessionId);}catch(error){if(!event.data.workspaceId)throw error;await ctx.sessions.create({sessionId:event.data.sessionId,workspaceId:event.data.workspaceId});ctx.sessions.open(event.data.sessionId);}send();}catch(error){window.parent.postMessage({type:'mandifuel-native-error',message:String(error.message||error)},location.origin);}};
   ctx.effect(()=>{window.addEventListener('message',select);return()=>window.removeEventListener('message',select);});
   ctx.effect(()=>ctx.sessions.list.subscribe(send));
   if(window.parent!==window)window.parent.postMessage({type:'mandifuel-native-ready'},location.origin);
  }
 })
});
