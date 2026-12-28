/* 三维场景。下面每个名字引擎都会用到，不需要的留空，不要删。坐标都是减去 job.json origin 之后的米。
   引擎已提供：RT[路线]=点列, CU[路线]=累计里程, len(k), at(k,s), near(k,点)=里程, segs, L[管线], onR, f(), O=calc 结果, par, t=秒, mode, cur */
/* ----- 分类 ----- */
const MAIN='main',HIDE=['min'],PID='',DEF=['min','（未填）',''],STN=1;
const FN={main:['主流程','#c2562b'],min:['其他','#8b999f']};
const I={/* '管线号':['main','起点 → 终点','P&ID 尾号'] */};
/* ----- 不判定成败的过流演示；w 是路线名，v 是视角名 ----- */
const MODES=[];
/* ----- 设备：EC 按 equip 的 group 给颜色；TANKS 半透明带水位；SEE 需要时变透明 ----- */
const EC={SUP:'#a7b1b5'};
const TANKS=[/* {g:'TKA',c:[x,y],r:半径,z:底标高,h:水深} */],SEE=[],GROUND=[-30,-30,30,30],GZ=-.06;
/* ----- 视角：[按钮名, 目标点, 方位角, 俯角, 距离]，all 必须有；V0 是每个工况的默认视角 ----- */
const VW={all:['全景',[0,0,1.5],-2.15,.62,47]};
const START='all',T_ON=2,V0=CASES.map(()=>'all');
/* ----- 路线 ----- */
const FATR={/* 路线:'管线号'，允许加粗显示的小管 */},FLOWC={w:'#2b86c9'},MIX=[.62,.74,.05];
const rad=k=>.06;              /* 流动芯半径，要比管内径小 */
function fixRoutes(){}         /* RT.x.push([x,y,z])：补模型里没有的接头段、拼接两段路线 */
function marks(){}             /* 用 near() 算阀门、注入点的里程 */
/* ----- 动画：f 每项 {k 路线, front 流到的里程, c 颜色键, v 速度, inj/mf 可选：从 inj 起染色到 mf} ----- */
function onCalc(){}
function S0(){const st={f:[],red:[],blink:{},see:[],full:[]};if(mode>=0)MODES[mode].w.forEach(k=>st.f.push({k,front:t*9,c:'w',v:1.6}));else for(const k in RT)st.f.push({k,front:t*6,c:'w',v:1.4});return st}
function phase(){return mode>=0?MODES[mode].t:t<3?'流体开始流动。':why(cur,par,O,STN)[0]}
/* ----- 界面补充 ----- */
function extraLines(){return []}   /* 没有流动但也要高亮的管线 */
function ctlFix(k,i){}             /* 按工况调整滑块范围 */
function followPath(){return RT[Object.keys(RT)[0]]}
const EQL=[/* [[x,y,z],'设备名',优先级] */];
function tags(st){return []}       /* [[x,y,z],'文字','eq|dr|bad|',优先级] */
function detail(l){return []}      /* 点管线时附加的 [名称,值] */
