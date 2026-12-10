"""Host presentation policy: no scalar cards or duplicate result windows."""
import copy
import hashlib
import json
import re

SCALAR_TEXT=re.compile(r'^\s*[+\-−]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+\-]?\d+)?\s*(?:[A-Za-zµμ°℃%][A-Za-z0-9µμ°℃%/·^²³* ._-]{0,24})?\s*$')


def content_key(node):
    # IDs in sources/columns are data identities; only component identity is ignored.
    value={k:v for k,v in node.items() if k not in {'id','title'}}
    return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest()[:20]


def clean_document(document):
    if not document:return None,[]
    document=copy.deepcopy(document);seen=set();removed=[]
    def scopes(node,scope):
        for child in node.get('children',[]):
            local=scope+(child['id'],) if node['type']=='tabs' or 'visible' in child else scope
            yield child,local
    def visit(node,scope=()):
        node.pop('evidence',None)
        if node['type'] in {'metric','evidence'} or node['type']=='text' and SCALAR_TEXT.fullmatch(node.get('text','')):removed.append(node['id']);return None
        original_key=content_key(node) if 'children' not in node and node['type'] not in {'controls','button'} else None
        if original_key and (scope,original_key) in seen:
            removed.append(node['id']);return None
        if 'children' in node:
            node['children']=[value for child,local in scopes(node,scope) if (value:=visit(child,local))]
            if not node['children']:removed.append(node['id']);return None
        elif original_key:seen.add((scope,original_key))
        return node
    def visit_slot(node):return visit(node,(node['id'],) if 'visible' in node else ()) if node else None
    root=visit_slot(document['root']);aside=visit_slot(document.get('aside'))
    if root is None:
        # Keep the native renderer available when a generated pane became empty.
        if aside:
            ids=set()
            def collect(n):
                ids.add(n['id'])
                for c in n.get('children',[]):collect(c)
            collect(aside);ident='retainedModel'
            while ident in ids:ident+='Host'
            root={'id':ident,'type':'model'}
        else:return None,removed
    document['root']=root
    if aside:document['aside']=aside
    else:document.pop('aside',None)
    return document,removed


def check_result_copy(document, previous):
    # Only review new or edited copy. Unrelated edits to legacy layouts stay possible.
    from adaptive_ui import walk_ui
    def copy_fields(doc):
        return {(n['id'],key):n[key] for n in walk_ui(doc) for key in ('text','caption')
                if isinstance(n.get(key),str) and (key=='caption' or n['type']=='text')}
    before,after=copy_fields(previous),copy_fields(document)
    changed_notes=False
    for (ident,key),value in after.items():
        if before.get((ident,key))==value:continue
        limit=180 if key=='text' else 120
        if len(value.strip())>limit:
            raise ValueError(f'{ident} 的文字过长。请围绕本轮所问，提炼结论、关键数值与必要条件，在 {limit} 字内重新撰写。完整过程留在 DSH 或报告。')
        changed_notes|=key=='text'
    total=lambda fields:sum(len(v.strip()) for (_,key),v in fields.items() if key=='text')
    if changed_notes and total(after)>360 and total(after)>=total(before):
        raise ValueError('结果说明过多，请合并重复内容，只保留本轮最重要的结论；主区和侧栏文字卡合计控制在 360 字以内。')
