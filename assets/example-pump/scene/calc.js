/* 虚构离心泵输送系统计算核心（二维页与三维页共用）。覆盖静压头、沿程/局部阻力、NPSHa、最小流量、关死/泄放保护与泵-管路联立交点 6 条基础公式。 */
var RHO=1000,G=9.81,PATM=101.3,ZPUMP=0.5;
var KP=13/3600;       /* 额定点 (60 m3/h, 45 m), H0=58 m => k_p = (58-45)/60^2 */
var KSYS=4.95/3600;   /* DN150吸入 + DN100排出(L=65m, f=0.020, sumK=8) => 60 m3/h 阻力 4.95 m */
var PAR={
 hs:['吸入罐液位 hs','m',0.3,4.8,0.1,{source:'示例 PFD / 储罐液位表',revPage:'Demo Rev 0',status:'confirmed'}],
 z2:['目标入口标高 Z2','m',2,24,0.5,{source:'示例设备布置与 ISO',revPage:'Demo Rev 0',status:'confirmed'}],
 p2:['目标容器压力 P2','kPag',0,460,5,{source:'示例工艺数据表',revPage:'Demo Rev 0',status:'confirmed'}],
 cvdp:['调节阀压降 ΔPcv','kPa',0,200,5,{source:'示例控制阀计算表',revPage:'Demo Rev 0',status:'confirmed'}],
 T:['介质温度 T','°C',10,95,1,{source:'示例工艺数据表',revPage:'Demo Rev 0',status:'confirmed'}],
 h0:['泵关死扬程 H0','m',35,80,1,{source:'示例厂家泵曲线',revPage:'Demo Rev 0',status:'confirmed'}],
 qmin:['最小连续流量 Qmin','m³/h',5,35,1,{source:'示例厂家泵数据表',revPage:'Demo Rev 0',status:'confirmed'}],
 qrec:['最小流量回流 Qrec','m³/h',0,30,1,{source:'示例限流孔板计算',revPage:'Demo Rev 0',status:'confirmed'}],
 npshr:['必需汽蚀余量 NPSHr','m',1.0,6.0,0.1,{source:'示例厂家泵曲线',revPage:'Demo Rev 0',status:'confirmed'}],
 pset:['安全阀设定 Pset','kPag',350,750,5,{source:'示例 PSV 数据表',revPage:'Demo Rev 0',status:'confirmed'}],
 dp:['下游设计压力 DP','kPag',350,750,5,{source:'示例管线表 LDT',revPage:'Demo Rev 0',status:'confirmed'}],
 sf:['吸入滤网阻力（假设）','m',0,3.0,0.05,{source:'工程假设（含脏堵裕量）',revPage:'—',status:'assumed'}]
};
var D={hs:3.0,z2:18.0,p2:150,cvdp:80,T:30,h0:58,qmin:20,qrec:0,npshr:3.2,pset:590,dp:620,sf:0.35};
var CASES=[
 {n:'设计工况正常运行',mode:'normal',p:{},c:['hs','p2','cvdp','T','h0','pset']},
 {n:'高温低液位 + 滤网脏堵（汽蚀风险）',mode:'normal',p:{hs:0.9,T:85,sf:1.8},c:['hs','T','sf','npshr']},
 {n:'低负荷节流（最小流量回流关闭）',mode:'normal',p:{p2:300,cvdp:105,qrec:0},c:['qrec','p2','cvdp','qmin']},
 {n:'出口憋压触发安全阀泄放保护',mode:'blocked',p:{hs:4.5,pset:590,dp:620},c:['hs','h0','pset','dp']},
 {n:'安全阀设定高于下游设计压力',mode:'blocked',p:{hs:4.5,pset:650,dp:620},c:['pset','dp','h0','hs']},
 {n:'目标背压过高（扬程不足无交点）',mode:'normal',p:{p2:430,cvdp:40},c:['p2','z2','h0','cvdp']}
];
var VT={ok:'成功',edge:'临界',na:'资料不足',fail:'失败'};
var RANK={ok:0,note:0,edge:1,na:2,fail:3};
/* ---------- 严格白名单校验与格式化 ---------- */
function f(x,n){return (typeof x==='number'&&isFinite(x))?(Math.round(x*Math.pow(10,n))/Math.pow(10,n)).toFixed(n):'—'}
function isValidSt(st){return st==='confirmed'||st==='assumed'}
function num(p,k,trial){
 if(!p||!(k in p))return null;
 var raw=p[k],st=null,ovr=!!(p._ovr&&p._ovr[k]);
 if(raw&&typeof raw==='object'){st=raw.status;raw=raw.value}
 else if(PAR[k]&&PAR[k][5]){st=PAR[k][5].status}
 if(!isValidSt(st)){
  if(!ovr)return null;
  if(trial&&trial.indexOf(pLabel(k))<0)trial.push(pLabel(k));
 }
 return (typeof raw==='number'&&isFinite(raw))?raw:null;
}
function pLabel(k){return PAR[k]?PAR[k][0]:k}
function reqBad(p,keys,miss,trial){
 var bad=[];
 keys.forEach(function(k){if(num(p,k,trial)===null){var lb=pLabel(k);bad.push(lb);if(miss&&miss.indexOf(lb)<0)miss.push(lb)}});
 return bad;
}
/* 水饱和蒸气压近似（Antoine，10–100 °C，单位 kPa） */
function pvWater(T){return Math.pow(10,8.07131-1730.63/(233.426+T))*0.133322}
function pumpH(h0,q){return Math.max(0,h0-KP*q*q)}
function sysH(hStatEff,q){return hStatEff+KSYS*q*q}
/* 联立求解 H0 - KP*(Qp + Qr)^2 = Hstat_eff + KSYS*Qp^2 （含最小流量回流分流耦合） */
function solveOp(h0,hStatEff,qRec){
 var qr=Math.max(0,qRec||0);
 var A=KP+KSYS,B=2*KP*qr,C=KP*qr*qr+hStatEff-h0;
 if(C>=0){return {qProc:0,qPump:qr,hOp:pumpH(h0,qr),noFlow:true}}
 var disc=B*B-4*A*C;
 var qp=Math.max(0,(-B+Math.sqrt(Math.max(0,disc)))/(2*A));
 var qtot=qp+qr;
 return {qProc:qp,qPump:qtot,hOp:pumpH(h0,qtot),noFlow:false};
}

function calc(ci,p,s){
 p=p||{};
 var C=CASES[ci],blocked=C.mode==='blocked',ck=[],miss=[],trial=[],add=function(a,b,c,l){ck.push([a,b,c,l])};
 var vHs=num(p,'hs',trial),vZ2=num(p,'z2',trial),vP2=num(p,'p2',trial),vCv=num(p,'cvdp',trial),vT=num(p,'T',trial);
 var vH0=num(p,'h0',trial),vQmin=num(p,'qmin',trial),vQrec=num(p,'qrec',trial),vNpshr=num(p,'npshr',trial);
 var vPset=num(p,'pset',trial),vDp=num(p,'dp',trial),vSf=num(p,'sf',trial);
 var o={
  C:C,blocked:blocked,hStat:null,hStatEff:null,qProc:0,qRec:vQrec||0,qPump:0,hOp:null,
  pSuc:null,pDis:null,pShut:null,npsha:null,npshMargin:null,trial:trial,
  cav:false,lowFlow:false,noFlow:false,lift:false,overDp:false,relProtected:false,
  flowDis:false,flowRec:false,flowRel:false
 };

 /* 1. 吸入压力与关死压力 */
 if(vHs!==null){o.pSuc=RHO*G*Math.max(0,vHs-ZPUMP)/1000}
 if(o.pSuc!==null&&vH0!==null){o.pShut=o.pSuc+RHO*G*vH0/1000}

 /* 2. 安全阀设定对下游设计压力 */
 var bDp=reqBad(p,['pset','dp'],miss,trial);
 if(bDp.length){
  add('安全阀设定对下游设计压力','缺：'+bDp.join('、'),'Pset ≤ DP','na');
 }else{
  o.overDp=vPset>vDp;
  add('安全阀设定对下游设计压力',f(vPset,0)+' kPag','≤ '+f(vDp,0)+' kPag',o.overDp?'fail':'ok');
 }

 /* 3. 憋压 / 关死保护场景 */
 if(blocked){
  var bSh=reqBad(p,['hs','h0','pset','dp'],miss,trial);
  if(bSh.length){
   add('出口憋压与泄放保护','缺：'+bSh.join('、'),'核对关死压力与安全阀保护','na');
  }else{
   o.pDis=Math.min(o.pShut,vPset);
   o.lift=o.pShut>vPset;
   if(o.overDp){
    add('出口憋压与泄放保护','关死 '+f(o.pShut,0)+' kPag，安全阀 '+f(vPset,0)+' > 设计 '+f(vDp,0),'下游无有效超压保护','fail');
   }else if(o.lift){
    o.relProtected=true;o.flowRel=true;
    add('出口憋压与泄放保护','关死 '+f(o.pShut,0)+' kPag > 设定 '+f(vPset,0)+' kPag','安全阀起跳保护下游（≤ '+f(vDp,0)+' kPag），须复核泄放量','edge');
   }else{
    add('出口憋压与泄放保护','关死 '+f(o.pShut,0)+' kPag','≤ 设定 '+f(vPset,0)+' kPag',o.pShut>0.9*vPset?'edge':'ok');
   }
  }
  add('憋压工况停泵/最小流量提醒','出口切断时须联锁停泵或保持最小流量回流','避免泵体过热汽化','note');
 }else{
  /* 4. 正常输送：静压头 + 泵/管路（含回流耦合）联立工作点 */
  var bOp=reqBad(p,['hs','z2','p2','cvdp','h0','qrec'],miss,trial);
  if(bOp.length){
   add('静压头与工作点流量','缺：'+bOp.join('、'),'泵扬程曲线与管路曲线须有有效交点','na');
  }else{
   o.hStat=(vZ2-vHs)+vP2*1000/(RHO*G);
   o.hStatEff=o.hStat+vCv*1000/(RHO*G);
   var sol=solveOp(vH0,o.hStatEff,vQrec);
   o.qProc=sol.qProc;o.qPump=sol.qPump;o.hOp=sol.hOp;o.noFlow=sol.noFlow;
   if(o.noFlow){
    add('静压头与工作点流量','有效静压头 '+f(o.hStatEff,1)+' m ≥ 泵可用扬程 '+f(o.hOp,1)+' m（含回流 '+f(vQrec,0)+' m³/h）','正向工艺管路须有有效交点','fail');
   }else{
    var hfPipe=KSYS*o.qProc*o.qProc;
    add('工作点流量与扬程','工艺 '+f(o.qProc,1)+' m³/h @ '+f(o.hOp,1)+' m（泵总 '+f(o.qPump,1)+'）','静压头 '+f(o.hStat,1)+' m + 沿程/局部 '+f(hfPipe,1)+' m','ok');
   }
  }

  /* 5. NPSHa vs NPSHr */
  var bNpsh=reqBad(p,['hs','T','sf','npshr'],miss,trial);
  if(bNpsh.length){
   add('抗汽蚀裕量（NPSHa）','缺：'+bNpsh.join('、'),'NPSHa − NPSHr ≥ 1.0 m','na');
  }else{
   var pv=pvWater(vT);
   o.npsha=(PATM-pv)*1000/(RHO*G)+(vHs-ZPUMP)-vSf;
   o.npshMargin=o.npsha-vNpshr;
   o.cav=o.npshMargin<0.5;
   add('抗汽蚀裕量（NPSHa）',f(o.npsha,2)+' m（裕量 '+f(o.npshMargin,2)+' m）','NPSHr '+f(vNpshr,1)+' m（建议裕量 ≥ 1.0 m）',o.cav?'fail':o.npshMargin<1.0?'edge':'ok');
  }

  /* 6. 最小连续流量检查 */
  var bMin=reqBad(p,['qmin','qrec','hs','z2','p2','cvdp','h0'],miss,trial);
  if(bMin.length){
   add('泵最小连续流量','缺：'+bMin.join('、'),'Q_pump ≥ Qmin','na');
  }else{
   o.lowFlow=o.qPump<vQmin;
   add('泵最小连续流量',f(o.qPump,1)+' m³/h（工艺 '+f(o.qProc,1)+' + 回流 '+f(vQrec,1)+'）','≥ '+f(vQmin,0)+' m³/h',o.lowFlow?'fail':o.qPump<1.1*vQmin?'edge':'ok');
  }

  /* 7. 正常排出压力对安全阀设定与设计压力 */
  var bPd=reqBad(p,['hs','h0','pset','z2','p2','cvdp','qrec'],miss,trial);
  if(bPd.length){
   add('正常排出压力对安全阀','缺：'+bPd.join('、'),'≤ 90% 安全阀设定','na');
  }else{
   o.pDis=o.pSuc+RHO*G*(o.hOp!==null?o.hOp:vH0)/1000;
   o.lift=o.pDis>vPset;
   add('正常排出压力对安全阀',f(o.pDis,0)+' kPag','≤ '+f(0.9*vPset,0)+' kPag（90% 设定 '+f(vPset,0)+'）',o.lift?'fail':o.pDis>0.9*vPset?'edge':'ok');
  }
 }

 if(trial.length){
  add('试算值未确认',trial.join('、')+'（滑块试算覆盖）','原文件未确认，不可作正式通过结论','edge');
 }

 var w=0;ck.forEach(function(c){w=Math.max(w,RANK[c[3]]!=null?RANK[c[3]]:2)});
 o.ck=ck;o.miss=miss;o.v=['ok','edge','na','fail'][w];
 if(o.v!=='na'){
  if(blocked){o.flowDis=false;o.flowRec=(vQrec||0)>0&&!o.overDp;o.flowRel=o.relProtected}
  else{o.flowDis=!o.noFlow&&!o.cav&&!o.lift&&!o.overDp;o.flowRec=(vQrec||0)>0&&!o.cav&&!o.overDp;o.flowRel=o.lift&&!o.overDp}
 }
 return o;
}

function why(ci,p,o,s){
 p=p||{};
 var vHs=num(p,'hs'),vT=num(p,'T'),vH0=num(p,'h0'),vPset=num(p,'pset'),vDp=num(p,'dp'),vQmin=num(p,'qmin'),vNpshr=num(p,'npshr');
 var missNote=(o.miss&&o.miss.length)?' 另缺/待确认资料：'+o.miss.join('、')+'。':'';
 var trialNote=(o.trial&&o.trial.length)?' 【试算值，未确认：'+o.trial.join('、')+'】':'';
 if(o.v==='na'){
  return ['关键设计输入不足或待确认（'+o.miss.join('、')+'），暂无法给出确定水力/压力结论。','请先核实上述参数的来源文件并确认状态后再复核。'];
 }
 if(o.overDp){
  return ['安全阀设定压力 '+f(vPset,0)+' kPag 高于下游管线设计压力 '+f(vDp,0)+' kPag，无法在憋压时保护下游系统。'+trialNote,'改法：将安全阀设定调至 ≤ '+f(vDp,0)+' kPag，或提高下游管线压力等级。'+missNote];
 }
 if(o.blocked){
  if(o.relProtected){
   return ['出口憋压时泵关死压力达 '+f(o.pShut,0)+' kPag，安全阀在 '+f(vPset,0)+' kPag 起跳泄放回罐，下游压力受限于设计压力 '+f(vDp,0)+' kPag 内（保护生效）。'+trialNote,'提醒：须进一步复核安全阀流道面积与排放背压，并设置停泵或最小流量回流防止泵内过热。'];
  }
  return ['出口憋压关死压力 '+f(o.pShut,0)+' kPag 未超安全阀设定 '+f(vPset,0)+' kPag（设计压力 '+f(vDp,0)+' kPag）。'+trialNote,'提醒：即使不超压，长期关死运行仍会导致泵内温升汽化。'];
 }
 if(o.cav){
  return ['发生汽蚀风险：介质 '+f(vT,0)+'°C、液位 '+f(vHs,1)+' m 时 NPSHa 为 '+f(o.npsha,2)+' m，相对 NPSHr '+f(vNpshr,1)+' m 裕量仅 '+f(o.npshMargin,2)+' m（低于 0.5 m）。'+trialNote,'改法：提高储罐最低液位报警值、清理或加大吸入滤网、降低介质温度或选用低 NPSHr 泵。'+missNote];
 }
 if(o.noFlow){
  return ['扬程不足，正向工艺管路无流量：系统有效静压头 '+f(o.hStatEff,1)+' m 已不低于泵可用扬程 '+f(o.hOp,1)+' m，泵与管路曲线无正向交点。'+trialNote,'改法：降低目标容器压力、减小调节阀压降或减小过度回流，或重选更高扬程离心泵。'+missNote];
 }
 if(o.lowFlow){
  var needRec=(vQmin!==null)?Math.ceil(Math.max(1,vQmin-o.qProc)):0;
  return ['低于泵最小连续流量：总流量 '+f(o.qPump,1)+' m³/h（工艺 '+f(o.qProc,1)+' + 回流 '+f(o.qRec,1)+'）低于 Qmin '+f(vQmin,0)+' m³/h，易引发内部回流振动与过热。'+trialNote,'改法：打开最小流量回流支路 P-103（注意开启回流会略降泵扬程并分流部分工艺流量，需使总流量 Q_proc + Q_rec ≥ '+f(vQmin,0)+' m³/h，试算可先调高 Qrec 至 ≥ '+needRec+' m³/h 后观察联立工作点）。'+missNote];
 }
 if(o.lift){
  return ['正常工况排出压力 '+f(o.pDis,0)+' kPag 高于安全阀设定 '+f(vPset,0)+' kPag，安全阀提前起跳导致介质回流。'+trialNote,'改法：核对安全阀设定与下游设计压力，或降低泵扬程/关死压头。'+missNote];
 }
 if(o.v==='edge'){
  if(o.trial&&o.trial.length&&(o.npshMargin==null||o.npshMargin>=1.0)&&(vQmin==null||o.qPump>=1.1*vQmin)&&(vPset==null||o.pDis<=0.9*vPset)){
   return ['基于滑块试算值（'+o.trial.join('、')+'原文件未确认），当前工作点 '+f(o.qProc,1)+' m³/h @ '+f(o.hOp,1)+' m 满足指标，但不可作为正式通过结论。','请先核实并确认上述参数的来源文件。'];
  }
  return ['工况基本可运行（工艺流量 '+f(o.qProc,1)+' m³/h，泵总流量 '+f(o.qPump,1)+' m³/h，扬程 '+f(o.hOp,1)+' m），但部分指标处于临界裕量区（见右侧逐项检查）。'+trialNote,'改法：重点复核处于「临界」状态的裕量项（汽蚀裕量、安全阀回座裕量或最小流量裕量）。'];
 }
 return ['离心泵输送工况成立：工艺工作点 '+f(o.qProc,1)+' m³/h @ '+f(o.hOp,1)+' m（泵总流量 '+f(o.qPump,1)+' m³/h），排出压力 '+f(o.pDis,0)+' kPag，NPSHa 裕量 '+f(o.npshMargin,2)+' m，满足最小流量与超压保护要求。','提醒：本计算基于单相不可压缩牛顿流体稳态简化模型，仅作工程辅助分析，不替代正式签字计算书。'];
}
