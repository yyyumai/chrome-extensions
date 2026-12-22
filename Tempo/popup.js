const output=document.querySelector('output'), message=document.querySelector('#status');
document.querySelector('#options').onclick=()=>chrome.runtime.openOptionsPage();
async function update(value){
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    const rate=await chrome.tabs.sendMessage(tab.id,{id:value?'set':'read',value},{frameId:0});
    if(!Number.isFinite(rate))throw Error();
    output.textContent=rate+'×';
    message.textContent='S / D で微調整　·　R で等速・復帰';
    for(const b of document.querySelectorAll('#speeds button'))b.classList.toggle('selected',+b.value===rate);
  }catch{
    output.textContent='—';
    message.textContent='動画が見つかりません。埋め込み動画は再生画面をクリックして S / D を試してください。';
  }
}
for(const rate of [.5,.75,1,1.25,1.5,2,2.5,3]){
  const b=document.createElement('button');
  b.value=rate;b.textContent=rate+'×';b.onclick=()=>update(rate);
  document.querySelector('#speeds').append(b);
}
update();
