const $=s=>document.querySelector(s), flags=['audio','remember','hidden','exclusive'];
const info=$('[role=status]');
function row({id,key,value},extra){
  const div=document.createElement('div');
  div.innerHTML='<select aria-label="操作"></select><input aria-label="キー" maxlength="1" pattern="[a-zA-Z0-9]"><input type="number" aria-label="倍率または秒数" step="any"><button type="button" aria-label="削除">×</button>';
  const [select,k,n,del]=div.children;
  for(const [code,[name]] of Object.entries(actions))select.add(new Option(name,code));
  select.value=id;select.disabled=!extra;k.value=key;
  k.oninput=()=>{k.value=k.value.toUpperCase()};
  function limits(){
    const code=select.value;
    n.hidden=n.disabled=actions[code].length===2;
    n.required=!n.disabled;
    n.min=['favorite','reset'].includes(code) ? 0.0625 : 0.01;
    n.max=['forward','back'].includes(code)?86400:16;
    n.value=actions[code][2]??'';
  }
  select.onchange=limits;limits();n.value=value??'';
  del.hidden=!extra;del.onclick=()=>{div.remove();info.textContent='未保存'};
  $('#keys').append(div);
}
function show(cfg){
  $('#keys').replaceChildren();
  cfg.keys.forEach((item,i)=>row(item,i>=Object.keys(actions).length));
  for(const name of flags)$('#'+name).checked=cfg[name];
  $('#exclude').value=cfg.exclude;
}
chrome.storage.local.get('settings').then(data=>show({...defaults,...data.settings}));
$('#add').onclick=()=>{row({id:'favorite',key:'',value:1.5},true);info.textContent='未保存'};
$('#reset').onclick=()=>{show(defaults);info.textContent='未保存'};
$('form').oninput=()=>info.textContent='未保存';
$('form').onsubmit=async e=>{
  e.preventDefault();
  const settings={keys:[],exclude:$('#exclude').value.trim().toLowerCase()};
  for(const name of flags)settings[name]=$('#'+name).checked;
  const used=new Set();
  for(const div of $('#keys').children){
    const [sel,k,n]=div.children,key=k.value.toUpperCase();
    if(key&&used.has(key)){info.textContent=key+' が重複しています';k.focus();return}
    used.add(key);settings.keys.push({id:sel.value,key,value:n.disabled?null:+n.value});
  }
  try{
    await chrome.storage.local.set({settings});
    if(!settings.remember)await chrome.storage.local.remove('last');
    info.textContent='保存しました';
  }catch{info.textContent='保存できませんでした'}
};
