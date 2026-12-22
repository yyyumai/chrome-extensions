(()=>{
  let cfg, last, active, hidden, target, host, panel, label, note='', timer, raf, enabled;
  const records=new Map(), roots=new Map();
  const valid=m=>m.isConnected && (m.localName==='video'||cfg.audio);
  function apply(m,rate){
    if(!valid(m))return false;
    try{
      m.playbackRate=clampRate(rate);
      return true;
    }catch{return false}
  }
  function attach(m){
    if(records.has(m))return;
    const ctrl=new AbortController(), rec={ctrl,mark:null};
    records.set(m,rec);
    const on=(event,fn)=>m.addEventListener(event,fn,{signal:ctrl.signal});
    function load(){
      rec.mark=null;rec.restore=null;
      if(cfg.remember && last)apply(m,last);
      schedule();
    }
    on('loadedmetadata',load);
    on('play',()=>{if(valid(m)){active=m;schedule()}});
    on('ratechange',schedule);
    on('pause',schedule);
    on('ended',schedule);
    on('emptied',()=>{rec.mark=null;rec.restore=null;schedule()});
    size.observe(m);
    load();
  }
  const size=new ResizeObserver(()=>schedule());
  function scan(node){
    if(node.nodeType===1){
      if(node.isConnected && node.matches('video,audio'))attach(node);
      if(node.shadowRoot)watch(node.shadowRoot);
    }
    for(const el of node.querySelectorAll('*')){
      if(el.matches('video,audio'))attach(el);
      if(el.shadowRoot)watch(el.shadowRoot);
    }
  }
  function watch(root){
    if(roots.has(root))return;
    const observer=new MutationObserver(changes=>{
      let removed=false;
      for(const c of changes){
        for(const n of c.addedNodes)if(n.nodeType===1 && n.isConnected && n!==host)scan(n);
        if(c.removedNodes.length)removed=true;
      }
      if(removed){
        for(const [m,r] of records)if(!m.isConnected){
          r.ctrl.abort();size.unobserve(m);records.delete(m);
          if(active===m)active=null;
        }
        for(const [root,obs] of roots)if(root.host&&!root.host.isConnected){
          obs.disconnect();roots.delete(root);
        }
      }
      if(records.size||target)schedule();
    });
    roots.set(root,observer);
    observer.observe(root,{childList:true,subtree:true});
    scan(root);
  }
  function choose(){
    let best=null, score=-1;
    for(const m of records.keys()){
      if(!valid(m))continue;
      const r=m.getBoundingClientRect();
      const area=Math.max(0,Math.min(innerWidth,r.right)-Math.max(0,r.left))*
        Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(0,r.top));
      const s=(!m.paused&&!m.ended?1e10:0)+(area?1e9:0)+(active===m?1e8:0)+area;
      if(s>score){score=s;best=m}
    }
    return best;
  }
  function build(){
    host=document.createElement('div');
    host.style.cssText='all:initial!important;position:fixed!important;z-index:2147483647!important;pointer-events:none!important';
    const shadow=host.attachShadow({mode:'closed'});
    const css=document.createElement('style');
    css.textContent=`
      div{display:flex;align-items:center;background:rgba(0,0,0,.35);color:rgba(255,255,255,.32);
          border-radius:7px;pointer-events:auto;overflow:hidden}
      button{cursor:pointer;border:0;background:none;color:inherit;font:400 15px/32px system-ui;
             white-space:nowrap;padding:0 8px;height:32px}
      .rate{min-width:48px;font:300 16px/32px "Helvetica Neue",Arial,sans-serif;
            font-variant-numeric:tabular-nums}
      div:hover,div:has(:focus-visible){background:rgba(0,0,0,.8);color:#eee}
      button:hover{background:#ffffff20}
      div:not(:hover):not(:has(:focus-visible)) button:not(.rate){display:none}
    `;
    panel=document.createElement('div');
    shadow.append(css,panel);
    for(const [id,t,title] of [['reset','','標準速度と直前の速度を切り替え'],['back','↶','戻す'],['slower','−','遅く'],['faster','＋','速く'],['forward','↷','進む'],['toggle','×','隠す']]){
      const b=document.createElement('button');
      b.title=title;b.textContent=t;
      if(id==='reset'){label=b;b.className='rate'}
      b.onclick=e=>{e.stopPropagation();if(e.isTrusted)run(cfg.keys.find(k=>k.id===id)||{id,value:actions[id][2]})};
      panel.append(b);
    }
  }
  function schedule(){if(!raf)raf=requestAnimationFrame(render)}
  function render(){
    raf=0;target=enabled?choose():null;
    if(!target||hidden||!chrome.runtime?.id){host?.remove();return}
    const r=target.getBoundingClientRect();
    const fs=document.fullscreenElement;
    if(!r.width||!r.height||r.bottom<0||r.right<0||r.left>=innerWidth||r.top>=innerHeight||
      (fs&&!fs.contains(target))||!target.checkVisibility({visibilityProperty:true,opacityProperty:true})){
      host?.remove();return;
    }
    if(!host)build();
    const parent=fs||document.documentElement;
    if(host.parentNode!==parent)parent.append(host);
    host.style.setProperty('left',Math.max(4,r.left+10)+'px','important');
    host.style.setProperty('top',Math.max(4,r.top+Math.min(10,Math.max(0,(r.height-32)/2)))+'px','important');
    label.textContent=note||target.playbackRate.toFixed(2);
  }
  function run({id,value}){
    const m=choose();if(!m)return;
    const rec=records.get(m);
    note='';clearTimeout(timer);
    try{
      switch(id){
        case 'toggle':hidden=!hidden;break;
        case 'mark':rec.mark=m.currentTime;note='✓ '+Math.floor(rec.mark)+' s';break;
        case 'jump':if(rec.mark===null)note='未設定';else m.currentTime=rec.mark;break;
        case 'forward':case 'back':{
          const t=m.currentTime+(id==='back'?-value:value);
          m.currentTime=Math.max(0,Number.isFinite(m.duration)?Math.min(t,m.duration):t);break;
        }
        default:{
          const current=m.playbackRate;
          const reset=id==='reset';
          const standard=reset ? clampRate(value) : null;
          const restore=reset && current===standard && rec.restore?.standard===standard;
          const rate=restore ? rec.restore.rate :
            id==='slower' ? current-value : id==='faster' ? current+value : value;
          if(!apply(m,rate)){note='変更不可';break}
          rec.restore=reset && !restore && current!==standard
            ? {standard,rate:current} : null;
          if(cfg.remember){
            last=m.playbackRate;
            if(chrome.runtime?.id)chrome.storage.local.set({last});
          }
        }
      }
    }catch{note='操作不可'}
    if(note)timer=setTimeout(()=>{note='';schedule()},1300);
    schedule();
    return m.playbackRate;
  }
  function configure(settings){
    cfg={...defaults,...settings};hidden=cfg.hidden;
    const domain=(location.hostname || location.ancestorOrigins?.[0]?.split('/')[2]?.split(':')[0] || '').toLowerCase();
    enabled=!cfg.exclude.toLowerCase().split(/[\s,]+/).some(d=>d&&(domain===d||domain.endsWith('.'+d)));
    if(enabled)watch(document);
    else{
      for(const obs of roots.values())obs.disconnect();
      roots.clear();size.disconnect();
      for(const r of records.values())r.ctrl.abort();
      records.clear();active=null;
    }
    schedule();
  }
  chrome.storage.local.get(['settings','last']).then(data=>{
    last=data.last;configure(data.settings);
    chrome.storage.onChanged.addListener((changes,area)=>{
      if(area!=='local')return;
      if(changes.last)last=changes.last.newValue;
      if(changes.settings)configure(changes.settings.newValue);
    });
    window.addEventListener('keydown',e=>{
      if(!enabled||!records.size||!chrome.runtime?.id||!e.isTrusted||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||
        e.composedPath().some(el=>el.isContentEditable||el.matches?.('input,textarea,select,[role="textbox"],[role="searchbox"]')))return;
      const binding=cfg.keys.find(k=>k.key&&k.key===e.key.toUpperCase());
      if(!binding||!choose())return;
      if(cfg.exclusive){e.preventDefault();e.stopImmediatePropagation()}
      if(!e.repeat||['back','forward','slower','faster'].includes(binding.id))run(binding);
    },true);
    for(const event of ['scroll','resize','fullscreenchange','pageshow'])window.addEventListener(event,schedule,true);
    chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
      if(sender.id!==chrome.runtime.id||!enabled||!choose())return;
      if(msg.id==='read')reply(choose().playbackRate);
      else if(msg.id==='set'&&Number.isFinite(msg.value))reply(run(msg));
    });
  });
})();
