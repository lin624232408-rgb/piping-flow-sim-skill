/* 通用最小计算核心（二维页与三维页共用）。请用真实设计输入替换以下示例数字，并注明来源与确认状态。 */
/* PAR: 键:[名称, 单位, 最小, 最大, 步长, {source, revPage, status}]  status 白名单: confirmed|assumed，其余一律判 na */
var PAR={
 dp:['下游设计压力','psig',50,300,1,{source:'示例管线表（替换）',revPage:'Rev 0',status:'confirmed'}],
 head:['上游最高压力','psig',50,300,1,{source:'示例设备/管网数据表（替换）',revPage:'Rev 0',status:'confirmed'}],
 set:['安全阀设定压力','psig',50,300,1,{source:'示例安全阀数据表（替换）',revPage:'Rev 0',status:'confirmed'}]
};
var D={dp:150,head:120,set:140};
/* mode: 'normal'（正常输送不应起跳）| 'relief'（憋压/超压泄放保护工况） */
var CASES=[
 {n:'正常运行（示例）',mode:'normal',p:{},c:['head','set','dp']},
 {n:'上游憋压触发泄放保护（示例）',mode:'relief',p:{head:160},c:['head','set','dp']},
 {n:'安全阀设定高于设计压力（示例）',mode:'normal',p:{head:160,set:165,dp:150},c:['head','set','dp']}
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
/* ck 每行：[检查项, 计算值, 要求, ok|edge|na|fail|note]；汇总优先级 fail(3) > na(2) > edge(1) > ok(0)=note(0) */
function calc(ci,p,s){
 p=p||{};
 var C=CASES[ci],isRel=C.mode==='relief',ck=[],miss=[],trial=[],add=function(a,b,c,l){ck.push([a,b,c,l])};
 var vDp=num(p,'dp',trial),vHead=num(p,'head',trial),vSet=num(p,'set',trial);
 var o={C:C,isRel:isRel,lift:false,nearSet:false,overDp:false,relProtected:false,flowOn:false,trial:trial};

 /* 1. 安全阀设定 vs 下游设计压力 */
 var b1=reqBad(p,['set','dp'],miss,trial);
 if(b1.length){
  add('安全阀设定对下游设计压力','缺：'+b1.join('、'),'≤ 下游设计压力','na');
 }else{
  o.overDp=vSet>vDp;
  add('安全阀设定对下游设计压力',f(vSet,0)+' psig','≤ '+f(vDp,0)+' psig',o.overDp?'fail':'ok');
 }

 /* 2. 上游最高压力 vs 安全阀设定（区分正常输送与泄放保护工况） */
 var b2=reqBad(p,['head','set'],miss,trial);
 if(b2.length){
  add('上游压力对安全阀设定','缺：'+b2.join('、'),isRel?'泄放保护工况：核对起跳与下游保护':'正常工况：≤ 90% 设定值留回座裕量','na');
 }else{
  o.lift=vHead>vSet;
  o.nearSet=!o.lift&&vHead>0.9*vSet;
  if(isRel){
   if(o.lift){
    if(vDp===null){
     reqBad(p,['dp'],miss,trial);
     add('憋压泄放保护状态','上游 '+f(vHead,0)+' psig > 设定 '+f(vSet,0)+' psig','缺下游设计压力，无法确认保护有效','na');
    }else if(o.overDp){
     add('憋压泄放保护状态','安全阀起跳但设定超设计压力','设定压力须 ≤ '+f(vDp,0)+' psig','fail');
    }else{
     o.relProtected=true;
     add('憋压泄放保护状态','安全阀在 '+f(vSet,0)+' psig 起跳泄放','下游受保护（≤ '+f(vDp,0)+' psig），须核对泄放量与背压','edge');
    }
   }else{
    add('憋压泄放保护状态',f(vHead,0)+' psig（未达起跳）','设定 '+f(vSet,0)+' psig',o.nearSet?'edge':'ok');
   }
  }else{
   add('正常工况压力裕量',f(vHead,0)+' psig','≤ '+f(0.9*vSet,1)+' psig（90% 安全阀设定）',o.lift?'fail':o.nearSet?'edge':'ok');
  }
 }

 /* 3. 无保护时上游压力对下游设计压力提示 */
 if(vHead!==null&&vDp!==null&&vHead>vDp){
  add('上游压力高于下游设计压力',f(vHead,0)+' psig > '+f(vDp,0)+' psig','依赖上游安全阀/泄放设施保护下游','note');
 }
 if(trial.length){
  add('试算值未确认',trial.join('、')+'（滑块试算覆盖）','原文件未确认，不可作正式通过结论','edge');
 }

 var w=0;ck.forEach(function(c){w=Math.max(w,RANK[c[3]]!=null?RANK[c[3]]:2)});
 o.ck=ck;o.miss=miss;o.v=['ok','edge','na','fail'][w];
 o.flowOn=(o.v==='ok'||(o.v==='edge'&&!o.lift));
 return o;
}
/* 返回 [原因, 改法或提醒]；所有文案与徽标严格一致，且不输出 NaN */
function why(ci,p,o,s){
 p=p||{};
 var vDp=num(p,'dp'),vHead=num(p,'head'),vSet=num(p,'set');
 var missNote=(o.miss&&o.miss.length)?' 另缺/待确认资料：'+o.miss.join('、')+'。':'';
 var trialNote=(o.trial&&o.trial.length)?' 【试算值，未确认：'+o.trial.join('、')+'】':'';
 if(o.v==='na'){
  return ['关键输入资料不足或尚未确认（'+o.miss.join('、')+'），暂无法判定压力匹配关系。','请先核实并确认上述参数的来源文件后再复核。'];
 }
 if(o.v==='fail'){
  if(o.overDp){
   return ['安全阀设定压力 '+f(vSet,0)+' psig 高于下游设计压力 '+f(vDp,0)+' psig，无法有效保护下游管线与设备。'+trialNote,'改法：将安全阀设定调至 ≤ '+f(vDp,0)+' psig，或复核下游管线设计等级。'+missNote];
  }
  return ['正常工况下上游最高压力 '+f(vHead,0)+' psig 已高于安全阀设定 '+f(vSet,0)+' psig，安全阀将起跳泄放，正常输送无法维持。'+trialNote,'改法：核对上游最高操作/关死压力与安全阀设定；若本工况属出口憋压保护，请按泄放工况复核泄放量与背压。'+missNote];
 }
 if(o.v==='edge'){
  if(o.relProtected){
   return ['上游憋压至 '+f(vHead,0)+' psig，安全阀在 '+f(vSet,0)+' psig 起跳泄放，下游压力受限于设计压力 '+f(vDp,0)+' psig 以内（保护生效）。'+trialNote,'提醒：本判断仅校核压力设定关系，仍须按规范核对安全阀泄放能力与排放背压。'];
  }
  if(o.nearSet){
   var pct=(vHead!==null&&vSet>0)?f(vHead/vSet*100,1):'—';
   return ['处于临界裕量区：上游最高压力 '+f(vHead,0)+' psig 已达安全阀设定 '+f(vSet,0)+' psig 的 '+pct+'%（超过 90% 裕量线），存在微漏或误起跳风险。'+trialNote,'改法：核对安全阀回座压差要求，适当拉大运行压力与设定值间距。'];
  }
  return ['基于滑块试算值（'+o.trial.join('、')+'原文件未确认），当前数值满足压力匹配，但不可作为正式通过结论。','请先回上游设计文件确认上述参数并将状态更新为 confirmed。'];
 }
 return ['正常压力关系成立：上游最高压力 '+f(vHead,0)+' psig 留足安全阀（'+f(vSet,0)+' psig）裕量，且设定不超过下游设计压力 '+f(vDp,0)+' psig。','提醒：实际工程应用前请替换示例数据并确认所有来源文件。'];
}
