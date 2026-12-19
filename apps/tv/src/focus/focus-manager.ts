import type { Direction } from '../input/remote-input';
export interface ScrollPosition { top:number; left:number }
export interface FocusSnapshot { scope:string; node:string|null; scroll:Record<string,ScrollPosition> }
export interface FocusNode { id:string; region:string; element:()=>HTMLElement|null; neighbors:Partial<Record<Direction,string|(()=>string)>> }
export interface FocusScope { id:string; initial:string; fallback:string; nodes:readonly FocusNode[]; scrollers?:Readonly<Record<string,()=>HTMLElement|null>> }
export function eligible(element:HTMLElement|null): element is HTMLElement {
  const visibility=element?.ownerDocument?.defaultView?.getComputedStyle(element).visibility;
  return !!element && element.isConnected!==false && visibility!=='hidden' && visibility!=='collapse' && !element.matches(':disabled,[aria-disabled="true"]') && !element.closest('[hidden],[inert]') && element.getClientRects().length>0;
}
/** Upper bound of one screen's focus graph. 256 broke Movies and Series on the TV (B4, 2026-12-18): the 453-title catalog puts
 *  about 700 cards on one screen, register() threw and the remote could not enter the screen. Screens page their grid below this. */
export const MAX_FOCUS_NODES=1200;
export class FocusManager {
  /** Node by id, per scope: a move looked through every node of the screen three times (B4: 136 ms median per press). */
  private nodes=new Map<string,Map<string,FocusNode>>();
  private scopes=new Map<string,FocusScope>();private parents:FocusSnapshot[]=[];
  private scopeId='';private currentId:string|null=null;
  private anchors=new Map<string,Map<string,string>>();
  private limit:number;
  constructor(limit=8) {this.limit=limit;}
  register(scope:FocusScope):void {
    if(!this.scopes.has(scope.id)&&this.scopes.size>=32)throw new Error('Focus registry limit');
    const byId=new Map(scope.nodes.map(n=>[n.id,n]));
    if(!scope.nodes.length || scope.nodes.length>MAX_FOCUS_NODES || byId.size!==scope.nodes.length || !byId.has(scope.initial) || !byId.has(scope.fallback)) throw new Error('Invalid focus scope');
    this.scopes.set(scope.id,scope);this.nodes.set(scope.id,byId);
  }
  get activeScope():string { return this.scopeId; }
  get activeNode():string|null { return this.currentId; }
  get depth():number {return this.parents.length;}
  private scope():FocusScope { const scope=this.scopes.get(this.scopeId);if(!scope)throw new Error('Focus scope missing');return scope; }
  /** Looked up at call time: a `neighbors` function may register the scope again with more nodes (screens that grow). */
  private node(id:string):FocusNode|undefined {return this.nodes.get(this.scopeId)?.get(id);}
  activate(id:string,preferred?:string):boolean {if(!this.scopes.has(id))return false;this.scopeId=id;this.currentId=null;return this.focus(preferred??this.scope().initial);}
  private remember(node:FocusNode):void {const regions=this.anchors.get(this.scopeId)??new Map<string,string>();regions.set(node.region,node.id);this.anchors.set(this.scopeId,regions);}
  anchor(scope:string,region:string,fallback:string):string {const id=this.anchors.get(scope)?.get(region);const node=id===undefined?undefined:this.nodes.get(scope)?.get(id);return node&&eligible(node.element())?node.id:fallback;}
  sync(id:string):boolean {const node=this.node(id);if(node&&eligible(node.element())){this.currentId=id;this.remember(node);return true;}return false;}
  focus(id:string):boolean {
    const take=(node:FocusNode|undefined):boolean=>{const el=node?.element()??null;if(!node||!eligible(el))return false;this.currentId=node.id;this.remember(node);el.focus({preventScroll:true});el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});return true;};
    const scope=this.scope();if(take(this.node(id))||take(this.node(scope.fallback)))return true;
    for(const node of scope.nodes)if(take(node))return true;
    this.currentId=null;return false;
  }
  move(direction:Direction):boolean {
    const scope=this.scope();let node=this.currentId===null?undefined:this.node(this.currentId);const visited=new Set<string>();
    while(node){visited.add(node.id);const edge=node.neighbors[direction],next=typeof edge==='function'?edge():edge;if(!next||visited.has(next))break;const target=this.node(next);if(!target)break;if(eligible(target.element()))return this.focus(next);node=target;}
    return this.focus(this.currentId??scope.fallback);
  }
  tab(previous=false):boolean {
    const nodes=this.scope().nodes.filter(n=>eligible(n.element()));if(!nodes.length){this.currentId=null;return false;}
    const i=nodes.findIndex(n=>n.id===this.currentId),next=(i+(previous?-1:1)+nodes.length)%nodes.length;return this.focus(nodes[next]!.id);
  }
  capture():FocusSnapshot {const scroll:Record<string,ScrollPosition>={};for(const [id,get]of Object.entries(this.scope().scrollers??{})){const el=get();if(el)scroll[id]={top:el.scrollTop,left:el.scrollLeft};}return {scope:this.scopeId,node:this.currentId,scroll};}
  restore(snapshot:FocusSnapshot):boolean {
    if(!this.scopes.has(snapshot.scope))return false;this.scopeId=snapshot.scope;const result=this.focus(snapshot.node??this.scope().fallback);
    for(const [id,pos]of Object.entries(snapshot.scroll)){const el=this.scope().scrollers?.[id]?.();if(el){el.scrollTop=pos.top;el.scrollLeft=pos.left;}}
    // Exact offsets when still visible; native nearest scrolling safely clamps changed content.
    (this.currentId===null?undefined:this.node(this.currentId))?.element()?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});return result;
  }
  push(id:string):boolean {if(this.parents.length>=this.limit||!this.scopes.has(id))return false;const parent=this.capture();this.parents.push(parent);if(this.activate(id))return true;this.parents.pop();this.restore(parent);return false;}
  pop():boolean {const parent=this.parents.pop();return parent?this.restore(parent):false;}
  reconcile():boolean {return this.focus(this.currentId??this.scope().fallback);}
  clear():void {this.scopes.clear();this.nodes.clear();this.anchors.clear();this.parents=[];this.scopeId='';this.currentId=null;}
}
