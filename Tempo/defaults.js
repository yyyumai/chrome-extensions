const actions = {
  toggle:['表示の切替','V'], slower:['遅く','S',0.1], faster:['速く','D',0.1],
  back:['秒戻す','Z',10], forward:['秒進む','X',10],
  reset:['標準速度・復帰','R',1], favorite:['お気に入り速度','G',2.5],
  mark:['マーカーを置く','M'], jump:['マーカーへ移動','J']
};
const defaults = {
  audio:true, remember:true, hidden:false, exclusive:false, exclude:'',
  keys:Object.entries(actions).map(([id,[,key,value]])=>({id,key,value:value??null}))
};
function clampRate(n){return Math.min(16,Math.max(.0625,Math.round(n*10000)/10000))}
