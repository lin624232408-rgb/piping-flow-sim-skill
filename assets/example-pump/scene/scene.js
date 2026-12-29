/* 离心泵输送系统三维场景（CSV 直出，无 Navisworks，无 FATR 主管隐藏硬编码） */
const MAIN='main',HIDE=[],PID='PID-PMP-',DEF=['main','（未填）',''],STN=1;
const FN={
 suc:['吸入主管（DN150）','#2b7bb3'],
 main:['排出主管（DN100）','#1c7348'],
 rec:['最小流量回流（DN50）','#a86100'],
 rel:['安全阀泄放（DN50）','#b92f1a']
};
const I={
 'P-101':['suc','储罐 TK-101 底部 → 离心泵 PMP-101 入口','01'],
 'P-102':['main','离心泵 PMP-101 出口 → 高位管廊（EL +18 m）→ 接收容器 V-102','01'],
 'P-103':['rec','泵出口支管 → 限流孔板 → 储罐 TK-101（最小流量保护）','02'],
 'P-104':['rel','泵出口安全阀 PSV-101 → 储罐 TK-101（超压泄放）','02']
};
const MODES=[
 {n:'正常输送演示',w:['suc','dis'],v:'all',t:'介质从 TK-101 经 P-101（DN150）进入离心泵，沿 P-102（DN100）升至 EL +18 m 进入 V-102。',u:'过流演示不作工况判定。'},
 {n:'最小流量回流演示',w:['suc','rec'],v:'pump',t:'低负荷时部分介质经 P-103（DN50）回流储罐，保证泵总流量 ≥ Qmin。',u:'过流演示不作工况判定。'}
];
const EC={TK:'#6ea6c9',PUMP:'#4e6e7d',VES:'#7e94a0'};
const TANKS=[{g:'TK',c:[0,0],r:2.35,z:0.1,h:3.0}],SEE=[],GROUND=[-12,-12,32,20],GZ=-.05;
const VW={
 all:['全景',[11,4,8],-2.25,.42,38],
 pump:['泵区',[6,0,2.5],-2.0,.45,16],
 high:['高位容器 V-102（EL +18 m）',[19,10,17],-2.3,.32,16]
};
const START='all',T_ON=1.5,V0=['all','pump','pump','pump','all','high'];
/* 注意：不把主管放进 FATR，确保主管激活时半透明管壁清晰可见 */
const FATR={},FLOWC={w:'#2b86c9',g:'#2c9c64',o:'#d98218',r:'#d5432a',d:'#d5432a'},MIX=[.2,.6,.8];
const rad=k=>k==='suc'?.052:k==='dis'?.034:.018;
function fixRoutes(){}
function marks(){}
function onCalc(){}
function S0(){
 const st={f:[],red:[],blink:{},see:[],full:[]};
 if(mode>=0){
  MODES[mode].w.forEach(k=>{if(RT[k])st.f.push({k,front:t*8,c:k==='rec'?'o':'w',v:1.8})});
  return st;
 }
 if(!O||O.v==='na')return st;
 if(O.overDp){
  if(RT.dis)st.red.push({k:'dis',a:0,b:len('dis')});
  st.blink.PUMP='#b92f1a';
  return st;
 }
 if(O.cav){
  if(RT.suc)st.red.push({k:'suc',a:0,b:len('suc')});
  st.blink.PUMP='#b92f1a';
  return st;
 }
 if(O.blocked){
  if(RT.suc&&(O.flowRel||O.flowRec))st.f.push({k:'suc',front:t*6,c:'w',v:1.2});
  if(O.flowRel&&RT.rel)st.f.push({k:'rel',front:t*7,c:'r',v:1.8});
  if(O.flowRec&&RT.rec)st.f.push({k:'rec',front:t*6,c:'o',v:1.5});
  if(RT.dis)st.red.push({k:'dis',a:0,b:Math.min(4,len('dis')),h:.5});
  return st;
 }
 if(O.noFlow){
  if(RT.dis)st.red.push({k:'dis',a:0,b:len('dis'),h:.55});
  st.blink.PUMP='#a86100';
  return st;
 }
 if(RT.suc)st.f.push({k:'suc',front:t*7,c:'w',v:1.6});
 if(O.flowDis&&RT.dis)st.f.push({k:'dis',front:Math.max(0,(t-.6)*8),c:'g',v:1.8});
 if(O.flowRec&&RT.rec)st.f.push({k:'rec',front:Math.max(0,(t-.6)*6),c:'o',v:1.5});
 if(O.flowRel&&RT.rel)st.f.push({k:'rel',front:Math.max(0,(t-.6)*7),c:'r',v:1.8});
 if(O.lowFlow)st.blink.PUMP='#b92f1a';
 return st;
}
function phase(){
 if(mode>=0)return MODES[mode].t;
 if(!O||O.v==='na'||O.v==='fail')return why(cur,par,O,STN)[0];
 return t<1.5?'离心泵启动，建立排出压头…':why(cur,par,O,STN)[0];
}
function extraLines(){return ['P-101','P-102']}
function ctlFix(k,i){}
function followPath(){return RT.dis||RT[Object.keys(RT)[0]]}
const EQL=[[[0,0,5.4],'储罐 TK-101',8],[[8,0,1.6],'离心泵 PMP-101',9],[[22,10,20.5],'高位容器 V-102 (EL +18 m)',8]];
function tags(st){
 const out=[];
 if(O&&O.cav)out.push([[6.9,0,1.2],'汽蚀风险：NPSHa '+f(O.npsha,2)+' m（裕量 '+f(O.npshMargin,2)+' m）','bad',12]);
 if(O&&O.overDp)out.push([[12,0,5.2],'超压风险：Pset > DP','bad',12]);
 if(O&&O.relProtected)out.push([[10,1.5,5.0],'PSV-101 起跳泄放保护','dr',11]);
 if(O&&O.lowFlow)out.push([[8,-2,3.4],'低于最小流量 Qmin','bad',11]);
 return out;
}
function detail(l){
 if(l==='P-102'&&O&&O.hOp!=null)return [['当前工作点',f(O.qProc,1)+' m³/h @ '+f(O.hOp,1)+' m'],['排出压力',f(O.pDis,0)+' kPag']];
 if(l==='P-101'&&O&&O.npsha!=null)return [['NPSHa',f(O.npsha,2)+' m']];
 return [];
}
