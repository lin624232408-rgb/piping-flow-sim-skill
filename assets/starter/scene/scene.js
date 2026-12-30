/* 三维场景（薄骨架）。下面每个名字引擎都会用到，不需要的留空，不要删。坐标均为减去 job.json origin 后的米。
   引擎已提供：RT[路线]=点列, CU[路线]=累计里程, len(k), at(k,s), near(k,点)=里程, segs, L[管线], onR, f(), O=calc 结果, par, t=秒, mode, cur */
/* ----- 分类 ----- */
const MAIN='main',HIDE=['min'],PID='',DEF=['min','（未填）',''],STN=1;
const FN={main:['主流程','#c2562b'],relief:['泄放支路','#d5432a'],min:['其他','#8b999f']};
const I={/* '管线号':['main','起点 → 终点','P&ID 尾号'] */};
/* ----- 不判定成败的过流演示；w 是路线名，v 是视角名 ----- */
const MODES=[];
/* ----- 设备：EC 按 equip 的 group 给颜色；TANKS 半透明带水位；SEE 需要时变透明（也可通过右栏“设备透视”勾选切半透明，适用于任意外壳如过滤器/燃机/空冷器/撬体） ----- */
const EC={SUP:'#a7b1b5',EQ:'#6d8794'};
const TANKS=[/* {g:'TKA',c:[x,y],r:半径,z:底标高,h:水深} */],SEE=[],GROUND=[-30,-30,30,30],GZ=-.06;
/* ----- 可选交互阀门开关（空数组时自动隐藏左侧栏；S0() 可读取 VLV[id] 控制支路开关） ----- */
const VALVES=[/* {id:'XV-101',label:'XV-101 进料阀',open:true,key:'xv101'} */];
/* ----- 视角：[按钮名, 目标点, 方位角, 俯角, 距离]，all 必须有；V0 是每个工况的默认视角 ----- */
const VW={all:['全景',[0,0,1.5],-2.15,.62,47]};
const START='all',T_ON=2,V0=CASES.map(()=>'all');
/* ----- 路线 ----- */
const FATR={/* 路线:'管线号'，允许加粗显示的小管 */},FLOWC={w:'#2b86c9',r:'#d5432a'},MIX=[.62,.74,.05];
const rad=k=>.06;              /* 流动芯回退半径（L3 模型优先使用 route_rads.json 逐顶点 0.78×S3D 管径） */
function fixRoutes(){}         /* 仅限 L1/L2 或模型确实未建的容器内部插管；L3 严禁对模型已有管线手写近似连线 */
function marks(){}             /* 用 near() 算阀门、注入点的里程 */
/* ----- 动画：按 O.v 与支路状态驱动，失败或资料不足时停止对应流动 ----- */
function onCalc(){}
function S0(){
 const st={f:[],red:[],blink:{},see:[],full:[]};
 if(mode>=0){
  MODES[mode].w.forEach(k=>{if(RT[k])st.f.push({k,front:t*9,c:'w',v:1.6})});
  return st;
 }
 if(!O||O.v==='na')return st;
 const keys=Object.keys(RT);
 const relKeys=keys.filter(k=>/^rel/i.test(k));
 const mainKeys=keys.filter(k=>!/^rel/i.test(k));
 if(O.v==='fail'){
  if(O.overDp){mainKeys.forEach(k=>st.red.push({k,a:0,b:len(k)}))}
  else if(O.lift){relKeys.forEach(k=>st.f.push({k,front:t*6,c:'r',v:1.4}))}
  return st;
 }
 if(O.lift){
  if(relKeys.length){relKeys.forEach(k=>st.f.push({k,front:t*6,c:'r',v:1.4}))}
  else{mainKeys.forEach(k=>st.red.push({k,a:0,b:len(k),h:.45}))}
  return st;
 }
 mainKeys.forEach(k=>st.f.push({k,front:t*6,c:'w',v:1.4}));
 return st;
}
function phase(){
 if(mode>=0)return MODES[mode].t;
 if(!O||O.v==='na'||O.v==='fail')return why(cur,par,O,STN)[0];
 return t<2?'工况校验中，介质开始沿主流程流动。':why(cur,par,O,STN)[0];
}
/* ----- 界面补充 ----- */
function extraLines(){return []}   /* 没有流动但也要高亮的管线 */
function ctlFix(k,i){}             /* 按工况调整滑块范围 */
function followPath(){return RT[Object.keys(RT)[0]]}
const EQL=[/* [[x,y,z],'设备名',优先级] */];
function tags(st){return []}       /* [[x,y,z],'文字','eq|dr|bad|',优先级] */
function detail(l){return []}      /* 点管线时附加的 [名称,值] */
