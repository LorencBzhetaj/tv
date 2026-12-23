import { translate, type MessageKey } from './locales';
import { readPreferences, savePreferences, viewportMetrics, type PreferenceStorage } from './preferences';
import { installRemoteInput, type RemoteAction, type KeyInput } from './input/remote-input';
import { configureOptionalKeys, tizenInputDevice, requestApplicationExit } from './input/tizen-keys';
import { FocusManager, eligible, type FocusNode } from './focus/focus-manager';
import { NavigationStack } from './navigation/navigation-stack';
import { createScreens, NAV_SCREENS, LIVE_SCREENS, type AppServices, type NavScreen, type Screen } from './app/screens';
import { createPlayerView, type PlayerHost } from './app/player-view';
import { createLiveService } from './live/live-service';
import { mediaOriginApproved } from './app/playback';

export interface FrameOptions { storage?: PreferenceStorage | undefined; onExit?: ()=>boolean; player?: PlayerHost;
  /** Optional remote keys to register (needs the tv.inputdevice privilege; dev identity only, 2026-12-03). */
  optionalKeys?: readonly string[];
  /** Narrow app hooks for dev-only integrations (LORI Remote): open a title's Details through normal navigation. */
  expose?: (api: FrameApi) => void }
export interface FrameApi { openDetails(workKey: string): boolean; screen(): string; buildAll(): void;
  /** LORI Cast stage 2: plays one checked direct URL through the normal player and media gate. False when refused or busy. */
  playUrl?(url: string, label: string): boolean }

export function mountFrame(host: HTMLElement, services: AppServices, options: FrameOptions = {}): ()=>void {
  const storage = options.storage, onExit = options.onExit ?? requestApplicationExit;
  const prefs = readPreferences(storage);
  const bindings: Array<{ node: HTMLElement; key: MessageKey }> = [];
  const named: Array<{ node: HTMLElement; attr: string; key: MessageKey }> = [];
  function element<K extends keyof HTMLElementTagNameMap>(tag: K, key?: MessageKey, cls?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag); if (key) bindings.push({ node, key }); if (cls) node.className = cls; return node;
  }
  function button(key: MessageKey, cls?: string): HTMLButtonElement { const node = element('button',key,cls); node.type = 'button'; return node; }
  function brand(): HTMLElement {
    const node = element('div',undefined,'brand'); const image = element('img'); image.src = 'assets/icon.png'; image.alt = ''; image.width = 48; image.height = 48;
    node.append(image,element('span','appTitle')); return node;
  }
  const frame = element('div',undefined,'app-frame'); frame.dataset.view = prefs.viewMode;
  const header = element('header',undefined,'app-header');
  const menuButton = button('menu','menu-button'); menuButton.id = 'frame-menu'; menuButton.setAttribute('aria-controls','frame-sidebar'); header.append(menuButton,brand());
  const headerActions = element('div',undefined,'header-actions');
  const searchButton = button('search','quiet'); searchButton.id = 'frame-header-search';
  const profilesButton = button('profiles','quiet'); profilesButton.id = 'frame-header-profiles';
  if (!services.profiles) { profilesButton.disabled = true; named.push({node:profilesButton,attr:'title',key:'later'}); }
  headerActions.append(searchButton,profilesButton); header.append(headerActions);
  const sidebar = element('aside',undefined,'sidebar'); sidebar.id = 'frame-sidebar'; sidebar.append(brand());
  const closeButton = button('closeMenu','close-menu'); closeButton.id='frame-close-menu'; sidebar.append(closeButton);
  const nav = element('nav',undefined,'nav'); named.push({node:nav,attr:'aria-label',key:'navigation'});
  const navButtons = new Map<string,HTMLButtonElement>();
  for (const key of ['home','live','guide','sports','movies','series','search','favorites','watchlist','apps','profiles','settings'] as const) {
    const control = button(key,'nav-item'); control.id = `frame-nav-${key}`;
    if (!(NAV_SCREENS as readonly string[]).includes(key) || (LIVE_SCREENS.has(key as NavScreen) && !services.live) || (key === 'sports' && !services.sports) || (key === 'profiles' && !services.profiles) || (key === 'apps' && !services.apps)) { control.disabled = true; named.push({node:control,attr:'title',key:'later'}); }
    navButtons.set(key,control); nav.append(control);
  }
  sidebar.append(nav);
  const scrim = element('button',undefined,'menu-scrim'); scrim.type = 'button'; scrim.tabIndex = -1;
  named.push({node:scrim,attr:'aria-label',key:'cancel'});
  const main = element('main'); main.id = 'frame-content'; main.setAttribute('aria-labelledby','frame-title');
  const title = element('h1'); title.id = 'frame-title'; main.append(title);
  const container = element('div',undefined,'screen'); container.id = 'frame-screen'; main.append(container);
  const settings = element('section',undefined,'preferences'); settings.id = 'frame-preferences'; settings.setAttribute('aria-labelledby','preferences-title'); settings.hidden = true;
  const settingsTitle = element('h2','settingsTitle'); settingsTitle.id = 'preferences-title'; settings.append(settingsTitle,element('p','settingsCopy','muted'));
  function choice(id: string, labelKey: MessageKey, copyKey: MessageKey, options: Array<[string,MessageKey]>): HTMLSelectElement {
    const row = element('div',undefined,'preference-row'); const words = element('div'); const label = element('label',labelKey); label.htmlFor = id;
    const copy = element('p',copyKey,'muted'); copy.id = `${id}-help`; words.append(label,copy);
    const select = element('select'); select.id = id; select.setAttribute('aria-describedby',copy.id);select.setAttribute('aria-haspopup','dialog');
    for (const [value,key] of options) { const option = element('option',key); option.value = value; select.append(option); }
    row.append(words,select); settings.append(row); return select;
  }
  const view = choice('frame-view','viewMode','viewCopy',[['full','full'],['standard','standard']]);
  const locale = choice('frame-language','language','languageCopy',[['en','english'],['sq','albanian']]);
  // Smart quality (M7): caps the resolver's source ranking per profile (stores.ranking.qualityCap).
  const quality = choice('frame-quality','quality','qualityCopy',[['auto','qualityAuto'],['1080','quality1080'],['720','quality720']]); main.append(settings);
  let qualityValue: 'auto'|'1080'|'720' = 'auto';
  const warning = element('p','storageError','storage-warning'); warning.setAttribute('role','status'); warning.hidden = true; main.append(warning);
  const status = element('p',undefined,'app-status'); status.id = 'frame-status'; status.setAttribute('role','status'); main.append(status);
  const footer = element('footer'); const notes = element('span');
  notes.append(element('span',services.build==='dev'?(services.online?'buildDevOnline':'buildDev'):'buildProduction'));
  if (!services.persistent) { const sep = element('span'); sep.textContent = ' · '; notes.append(sep,element('span','sessionOnly')); }
  // Keyboard help is for the PC preview only; on the TV (Tizen runtime present) the remote is self-evident.
  const pcHelp=element('span','pcHelp','pc-help');pcHelp.hidden='tizen' in window;footer.append(notes,pcHelp);
  frame.append(sidebar,header,main,footer,scrim); host.append(frame);
  const focus=new FocusManager(12);const navigation=new NavigationStack({screen:'home',focus:null,state:{}});
  const optionalKeys=configureOptionalKeys(tizenInputDevice(),options.optionalKeys??[],!!options.optionalKeys?.length); // Production passes none: no query, registration or privilege.
  let menuOpen = false; let dialog: 'view'|'language'|'quality'|'exit'|null = null;let exitPending=false;let titleKey: MessageKey = 'home';let currentNav: NavScreen = 'home';let covered=false;
  const dialogs=new Map<string,HTMLElement>();
  function node(id:string,region:string,neighbors:FocusNode['neighbors']):FocusNode {return {id,region,neighbors,element:()=>document.getElementById(id)};}
  const scrollers={main:()=>main,sidebar:()=>sidebar};
  const navIds=NAV_SCREENS.map(s=>`frame-nav-${s}`);
  function chrome(scope:string,firstContent:string|undefined,current:NavScreen):FocusNode[] {
    const content=()=>firstContent?focus.anchor(scope,'content',firstContent):'frame-menu';
    return [
      node('frame-menu','header',{down:content,right:'frame-header-search',left:`frame-nav-${current}`}),
      node('frame-header-search','header',{left:'frame-menu',right:'frame-header-profiles',down:content}),
      node('frame-header-profiles','header',{left:'frame-header-search',down:content}),
      ...navIds.map((id,i)=>node(id,'sidebar',{...(i?{up:navIds[i-1]!}:{}),...(navIds[i+1]?{down:navIds[i+1]!}:{}),right:content})),
    ];
  }
  function registerMenu():void {
    focus.register({id:'menu',initial:`frame-nav-${currentNav}`,fallback:'frame-close-menu',scrollers,nodes:[
      node('frame-close-menu','menu',{down:navIds[0]!}),...navIds.map((id,i)=>node(id,'menu',{up:i?navIds[i-1]!:'frame-close-menu',...(navIds[i+1]?{down:navIds[i+1]!}:{})})),
    ]});
  }
  function createDialog(id:'view'|'language'|'quality'|'exit',titleKey:MessageKey,choices:Array<[string,MessageKey,()=>void]>):void {
    const panel=element('section',undefined,'focus-dialog');panel.id=`frame-dialog-${id}`;panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby',`${panel.id}-title`);
    const heading=element('h2',titleKey);heading.id=`${panel.id}-title`;panel.append(heading);
    if(id==='exit')panel.append(element('p','exitCopy'));
    const ids:string[]=[];
    for(const [suffix,key,run]of choices){const control=button(key);control.id=`${panel.id}-${suffix}`;control.addEventListener('click',run);ids.push(control.id);panel.append(control);}
    const cancel=button('cancel');cancel.id=`${panel.id}-cancel`;cancel.addEventListener('click',closeDialog);ids.push(cancel.id);panel.append(cancel);
    const error=element('p','exitUnavailable','storage-warning');error.id='frame-exit-error';error.hidden=true;if(id==='exit'){error.setAttribute('role','status');panel.append(error);}
    frame.append(panel);dialogs.set(id,panel);
    focus.register({id,initial:id==='exit'?cancel.id:ids[0]!,fallback:cancel.id,scrollers,nodes:ids.map((key,i)=>node(key,'dialog',{up:ids[Math.max(0,i-1)]!,down:ids[Math.min(ids.length-1,i+1)]!,left:ids[Math.max(0,i-1)]!,right:ids[Math.min(ids.length-1,i+1)]!}))});
  }
  createDialog('view','viewMode',[['full','full',()=>{closeDialog();setView('full');}],['standard','standard',()=>{closeDialog();setView('standard');}]]);
  createDialog('language','language',[['en','english',()=>{closeDialog();setLocale('en');}],['sq','albanian',()=>{closeDialog();setLocale('sq');}]]);
  createDialog('quality','quality',(['auto','1080','720'] as const).map(v=>[v,v==='auto'?'qualityAuto':v==='1080'?'quality1080':'quality720',()=>{closeDialog();setQuality(v);}] as [string,MessageKey,()=>void]));
  createDialog('exit','exitTitle',[['confirm','exitApp',()=>{if(exitPending)return;exitPending=true;try{if(onExit())return;}catch{/* Remain in a cancelable dialog if platform exit fails. */}exitPending=false;document.getElementById('frame-exit-error')!.hidden=false;}]]);
  function render(): void {
    document.documentElement.lang = prefs.locale; document.title = translate(prefs.locale,'appTitle');
    for (const {node,key} of bindings) node.textContent = translate(prefs.locale,key);
    for (const {node,attr,key} of named) node.setAttribute(attr,translate(prefs.locale,key));
    title.textContent = translate(prefs.locale,titleKey);
    document.getElementById('boot-status')!.textContent = translate(prefs.locale,'ready');
    frame.dataset.view = prefs.viewMode; frame.dataset.menu = String(menuOpen); view.value = prefs.viewMode; locale.value = prefs.locale; quality.value = qualityValue;
    for (const [key,control] of navButtons) { const on=key===currentNav; control.className=on?'nav-item selected':'nav-item'; if(on)control.setAttribute('aria-current','page'); else control.removeAttribute('aria-current'); }
    sidebar.hidden = prefs.viewMode === 'full' && !menuOpen; closeButton.hidden = !menuOpen; menuButton.setAttribute('aria-expanded',String(menuOpen));
    const blocked=menuOpen||!!dialog||covered;
    header.inert = blocked; main.inert = blocked; footer.inert = blocked;sidebar.inert=!!dialog||covered;
    scrim.hidden=!menuOpen&&!dialog;
    for(const [id,panel]of dialogs)panel.hidden=id!==dialog;
    view.setAttribute('aria-expanded',String(dialog==='view'));locale.setAttribute('aria-expanded',String(dialog==='language'));quality.setAttribute('aria-expanded',String(dialog==='quality'));
    for(const [id,value]of [['view',prefs.viewMode],['language',prefs.locale],['quality',qualityValue]])for(const suffix of (id==='view'?['full','standard']:id==='language'?['en','sq']:['auto','1080','720'])){const control=document.getElementById(`frame-dialog-${id}-${suffix}`)!;control.setAttribute('aria-pressed',String(suffix===value));control.className=suffix===value?'selected':'';}
    if (menuOpen) { sidebar.setAttribute('role','dialog'); sidebar.setAttribute('aria-modal','true'); sidebar.setAttribute('aria-label',translate(prefs.locale,'navigation')); }
    else { sidebar.removeAttribute('role'); sidebar.removeAttribute('aria-modal'); sidebar.removeAttribute('aria-label'); }
  }
  const screens=createScreens({container,main,focus,navigation,locale:()=>prefs.locale,chrome,
    showing:(screen:Screen,current:NavScreen)=>{titleKey=current;currentNav=current;settings.hidden=screen!=='settings';render();},
    settingsRows:()=>[['frame-view'],['frame-language'],['frame-quality']],
    status:text=>{status.textContent=text;},
    play:(entry,action)=>{if(player)void player.play(entry,action.workKey,action.startMs);},
    playLive:(id,ring)=>{if(player&&services.live)void player.playLive(services.live,id,ring);},activeLive:()=>player?player.lastLiveChannel():null,
    profileChanged:()=>{void player?.close();void services.stores.ranking.get(services.profileId()).then(p=>{qualityValue=p.qualityCap===1080?'1080':p.qualityCap===720?'720':'auto';render();}).catch(()=>undefined);},
  },services);
  const player=options.player?createPlayerView({parent:frame,focus,locale:()=>prefs.locale,services,host:options.player,
    covering:on=>{covered=on;frame.dataset.player=on?'open':'closed';document.documentElement.dataset.player=on?'open':'closed';render();},
    closed:()=>{void screens.refresh(screens.screen()==='details'?'details-primary':null);},
  }):null;
  function setMenu(open: boolean): void {
    if (open === menuOpen || dialog || covered) return;
    if (open) registerMenu();
    menuOpen = open; render();
    if(open){if(!focus.push('menu')){menuOpen=false;render();focus.reconcile();}}else focus.pop();
  }
  function openDialog(id:'view'|'language'|'quality'|'exit'):void {
    if(dialog)return;dialog=id;render();
    if(!focus.push(id)){dialog=null;render();return;}
    if(id!=='exit')focus.focus(`frame-dialog-${id}-${id==='view'?prefs.viewMode:id==='language'?prefs.locale:qualityValue}`);
  }
  function closeDialog():void {if(!dialog)return;dialog=null;render();focus.pop();document.getElementById('frame-exit-error')!.hidden=true;}
  function persist(): void { warning.hidden = savePreferences(storage,prefs); }
  function setView(value: string): void {
    const previous = document.activeElement; const top = main.scrollTop;
    prefs.viewMode = value === 'standard' ? 'standard' : 'full'; persist(); render();
    if (previous instanceof HTMLElement && previous.closest('[hidden]')) focus.focus('frame-menu'); main.scrollTop = top;
  }
  function setQuality(value:string):void {
    const v=value==='1080'||value==='720'?value:'auto';qualityValue=v;render();const profile=services.profileId();
    void services.stores.ranking.get(profile).then(p=>services.stores.ranking.put(profile,{...p,qualityCap:v==='auto'?null:Number(v)})).catch(()=>{warning.hidden=false;});
  }
  void services.stores.ranking.get(services.profileId()).then(p=>{qualityValue=p.qualityCap===1080?'1080':p.qualityCap===720?'720':'auto';render();}).catch(()=>undefined);
  function setLocale(value:string):void {const top=main.scrollTop;prefs.locale=value==='sq'?'sq':'en';persist();render();main.scrollTop=top;void screens.refresh();player?.relabel();}
  function goTo(screen:NavScreen):void { if (menuOpen) setMenu(false); void screens.go(screen); }
  menuButton.addEventListener('click',()=> { focus.sync(menuButton.id);if (prefs.viewMode === 'full') setMenu(!menuOpen); else focus.focus(`frame-nav-${currentNav}`); });
  closeButton.addEventListener('click',()=>setMenu(false)); scrim.addEventListener('click',()=>{if(dialog)closeDialog();else setMenu(false);});
  searchButton.addEventListener('click',()=>goTo('search'));
  profilesButton.addEventListener('click',()=>goTo('profiles'));
  for (const screen of NAV_SCREENS) navButtons.get(screen)!.addEventListener('click',()=>goTo(screen));
  view.addEventListener('change',()=>setView(view.value));
  locale.addEventListener('change',()=>setLocale(locale.value));
  quality.addEventListener('change',()=>setQuality(quality.value));
  quality.addEventListener('mousedown',event=>{event.preventDefault();focus.focus(quality.id);openDialog('quality');});
  view.addEventListener('mousedown',event=>{event.preventDefault();focus.focus(view.id);openDialog('view');});
  locale.addEventListener('mousedown',event=>{event.preventDefault();focus.focus(locale.id);openDialog('language');});
  function dispatch(action:RemoteAction,event:KeyInput):boolean {
    const target=event.target instanceof HTMLElement?event.target:document.activeElement;
    if(!(target instanceof HTMLElement)||!eligible(target))return false;
    focus.sync(target.id);
    const editing=target.matches('input,textarea,[contenteditable="true"]');
    if(editing&&action!=='back'&&action!=='up'&&action!=='down')return false;
    if(action==='back'){
      if(editing&&event.key==='Backspace')return false;
      navigation.back({dismissModal:()=>{if(dialog){closeDialog();return true;}if(player?.back())return true;return screens.closeSources()||screens.searchBack();},dismissMenu:()=>{if(!menuOpen)return false;setMenu(false);return true;},restore:entry=>{void screens.restore(entry);},requestExit:()=>{if(screens.screen()!=='home')void screens.go('home');else openDialog('exit');}},performance.now());return true;
    }
    if(player?.wake(action))return true;
    if(player?.media(action))return true;
    if(action==='menu'){if(!dialog&&!covered){if(prefs.viewMode==='full')setMenu(!menuOpen);else focus.focus(`frame-nav-${currentNav}`);}return true;}
    if(action==='toggleView'){if(dialog||menuOpen||covered||target.matches('select'))return false;setView(prefs.viewMode==='full'?'standard':'full');return true;}
    if(action==='tabNext'||action==='tabPrevious'){if(!menuOpen&&!dialog&&!covered)return false;focus.tab(action==='tabPrevious');return true;}
    if(action==='ok'){if(target===view){openDialog('view');return true;}if(target===locale){openDialog('language');return true;}if(target===quality){openDialog('quality');return true;}if(target.matches('button')){target.click();return true;}return false;}
    if(action==='up'||action==='down'||action==='left'||action==='right'){focus.move(action);return true;}
    return false;
  }
  function syncFocus(event:FocusEvent):void {if(event.target instanceof HTMLElement)focus.sync(event.target.id);}
  frame.addEventListener('focusin',syncFocus);
  const disposeInput=installRemoteInput(frame,dispatch,optionalKeys.codes,(action,event)=>{
    if(['play','pause','playPause'].includes(action))return covered;
    if(['red','green','yellow','blue'].includes(action))return false;
    const target=event.target;if(!(target instanceof HTMLElement)||!eligible(target))return false;
    if(target.matches('input,textarea,[contenteditable="true"]'))return (action==='back'&&event.key!=='Backspace')||action==='up'||action==='down';
    return !(action==='toggleView'&&(dialog||menuOpen||covered||target.matches('select')));
  });
  const observer=typeof MutationObserver==='undefined'?null:new MutationObserver(()=>focus.reconcile());
  observer?.observe(frame,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','disabled','inert','aria-disabled','style']});
  function resumeFocus():void {if(!document.hidden)focus.reconcile();}
  document.addEventListener('visibilitychange',resumeFocus);
  function resize(): void { const metrics = viewportMetrics(window.innerWidth,window.innerHeight); frame.style.setProperty('--ui-scale',String(metrics.scale)); frame.style.setProperty('--safe',`${metrics.safe}px`); }
  window.addEventListener('resize',resize);resize();render();registerMenu();
  // Chrome-only Home scope until the first screen render resolves its data.
  focus.register({id:'screen-home',initial:'frame-menu',fallback:'frame-menu',scrollers,nodes:chrome('screen-home',undefined,'home')});focus.activate('screen-home');
  void screens.go('home');
  options.expose?.({ openDetails: key => { if (!services.catalog.get(key as never) || (services.profiles && !services.profiles.allows(key, k => services.catalog.certification(k as never)))) return false; if (menuOpen) setMenu(false); void screens.go('details', key as never); return true; }, screen: () => screens.screen(), buildAll: () => screens.buildAll(),
    // Cast: a one-channel list through the normal player (Back, release barrier, sleep timer, final media gate).
    playUrl: (url, label) => {
      if (!player || services.profiles?.restricted() || frame.dataset.player === 'open' || !mediaOriginApproved(url, services.mediaApproved)) return false;
      const one = createLiveService({ channels: [{ id: 'cast', name: label, url }], playable: u => mediaOriginApproved(u, services.mediaApproved), origin: 'user', merge: false });
      if (menuOpen) setMenu(false);
      void player.playLive(one, 'cast'); return true;
    } });
  return ()=>{observer?.disconnect();disposeInput();optionalKeys.dispose();window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',resumeFocus);frame.removeEventListener('focusin',syncFocus);focus.clear();frame.remove();};
}
