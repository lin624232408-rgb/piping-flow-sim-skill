/* 示例三维场景（纯虚构坐标、位号与参数），演示注入点混合、封闭段发红、分析仪震荡、透明过滤器与水罐混药等模式。 */
const MAIN='dose',HIDE=['min'],PID='PID-',DEF=['min','小口径排放、放空或仪表管',''],STN=1;
const FN={dose:['加药管','#8aa300'],fill:['补水到罐','#2b7bb3'],rec:['回流到罐','#0b8f87'],suc:['泵吸入','#5a62b8'],dis:['泵出口到管网','#c2562b'],tst:['试泵回罐','#8a5bb0'],rel:['超压泄放','#c43a72'],min:['小管、排放等','#8b999f']};
const I={
 'CH-101':['dose','加药撬出口 1 → 切断阀 XV-1 → 单向阀 → 注入点 INJ-1，加到回流管 W-201','001'],
 'CH-102':['dose','加药撬出口 2 → 切断阀 XV-2 → 单向阀 → 注入点 INJ-2，加到补水管 W-102','001'],
 'W-101':['fill','厂区来水 → 过滤器入口','002'],
 'W-102':['fill','过滤器出口 → 补水流量计 FT-F1 → 注入点 INJ-2 → 分到储罐 A/B','002'],
 'W-103':['fill','补水总管 → 液位阀 → 储罐 A','002'],
 'W-104':['fill','补水总管 → 液位阀 → 储罐 B','002'],
 'W-201':['rec','主泵出口总管 → 大回流阀 PCV-L → 主回流流量计 FT-R1 → 注入点 INJ-1 → 在线分析仪 AT-1','003'],
 'W-202':['rec','主泵出口总管 → 小回流阀 PCV-S → 小回流流量计 FT-R2 → 汇入 W-201','003'],
 'W-203':['rec','回流总管 → 分到储罐 A、储罐 B','003'],
 'W-301':['suc','储罐 A/B 出水 → 泵组吸入总管','004'],
 'W-302':['dis','稳压泵出口 → 主出口总管 W-303','004'],
 'W-303':['dis','主泵/备用泵出口总管 → 地下供水管网','004'],
 'W-304':['tst','试泵支路 → 试泵流量计 → 回储罐','004'],
 'W-401':['rel','过滤器安全阀泄放','002'],
 'W-901':['min','储罐溢流与排放','004']
};
/* ===== 过流演示 ===== */
const MODES=[
 {n:'稳压泵补压',w:['s_jp','jp_hdr'],v:'pump',t:'稳压泵从储罐吸水，打进总管维持管网压力（示例 100 psig 启、110 psig 停）。',u:'小回流阀要 120 psig 才开，此时水不回罐，不经过回流注入点 INJ-1。'},
 {n:'主电动泵供水',w:['s_mp','mp_hdr'],v:'pump',t:'主电动泵吸罐水送往厂区供水管网。',u:'用水少时管网抬升到 120 psig 以上，小回流阀打开，水才会经 INJ-1 回罐。'},
 {n:'备用柴油泵供水',w:['s_sb','sb_hdr'],v:'pump',t:'备用柴油泵取罐水并入总管，送往管网。',u:'正常送网水不经过回流注入点。'},
 {n:'试泵回罐',w:['s_mp','tst_mp'],v:'all',t:'试泵水经试泵回罐管 W-304 回到储罐。',u:'试泵支路不经过两个加药注入点，循环水不会加药。'}
];
/* ===== 设备与视角（虚构整洁坐标） ===== */
const TA=[16,-4],TB=[16,12],TANKS=[{g:'TKA',c:TA,r:5.5,z:.3,h:8.0},{g:'TKB',c:TB,r:5.5,z:.3,h:8.0}],GROUND=[-18,-18,28,24],GZ=-.06,SEE=['FILT'];
const EC={SUP:'#a7b1b5',SKF:'#8f9a9e',SKP:'#8aa300',JOCK:'#3f7fa8',MAINP:'#b5422c',STBY:'#d08a1c',TKA:'#b9c8cf',TKB:'#b9c8cf',FILT:'#5e7d8c',INJ:'#4c5d65'};
const VW={
 all:['全景',[4,1,2],-2.15,.62,42],
 dose:['加药管走向',[2,-6,1],-1.2,.75,20],
 skid:['加药撬',[0.5,-10,1.5],-1.0,.45,8],
 inj1:['回流注入点 INJ-1',[4,-2,1.5],-.5,.5,4.5],
 inj2:['补水注入点 INJ-2',[4,-6,1.5],-1.1,.45,4.5],
 pump:['供水泵组',[-6,3,1.5],-2.7,.55,20],
 rec:['回流管全线',[6,3,2],-2.3,.8,32]
};
const START='dose',T_ON=6.2;
const V0=['dose','dose','all','rec','rec','inj1','inj2','inj2','dose','dose','skid'];
/* ===== 路线与关键里程 ===== */
const FATR={dose1:'CH-101',dose2:'CH-102'},FLOWC={d:'#9db800',suc:'#4a86c5',w:'#2b86c9'},MIX=[.62,.74,.05];
const rad=k=>k.startsWith('dose')?.014:/^s_|jp_/.test(k)?.05:/^fill|rec/.test(k)?.075:.06;
function fixRoutes(){
 function intoTank(k,c){if(!RT[k]||!RT[k].length)return;const p=RT[k],e=p[p.length-1],d=[c[0]-e[0],c[1]-e[1]],n=Math.hypot(d[0],d[1])||1;p.push([e[0]+d[0]/n*1.2,e[1]+d[1]/n*1.2,e[2]],[e[0]+d[0]/n*1.8,e[1]+d[1]/n*1.8,6.0])}
 ['fillA','recA','mp_recA','tst_mp'].forEach(k=>intoTank(k,TA));['fillB','recB','mp_recB'].forEach(k=>intoTank(k,TB));
 if(RT.fill1&&RT.fillA){const thr=RT.fill1.concat([[-4,-6,2.5],[-4,-6,1.5]]);RT.fillA=thr.concat(RT.fillA);if(RT.fillB)RT.fillB=thr.concat(RT.fillB)}
}
const S1=[4,-2,1.5],S2=[4,-6,1.5],INJ={},XV={},CKV={};
function marks(){
 ['recA','recB','mp_recA','mp_recB'].forEach(k=>{if(RT[k])INJ[k]=near(k,S1)});
 ['fillA','fillB'].forEach(k=>{if(RT[k])INJ[k]=near(k,S2)});
 if(RT.dose1){XV.dose1=near('dose1',[4,-0.3,1.5]);CKV.dose1=near('dose1',[4,-1.2,1.5])}
 if(RT.dose2){XV.dose2=near('dose2',[4,-4.4,1.5]);CKV.dose2=near('dose2',[4,-5.2,1.5])}
}
/* ===== 随时间变化的状态 ===== */
let clv=[];
function onCalc(){clv=[];const vQ=num(par,'q');if(!O||O.v==='na'||O.C.k!='cl'||O.dz==null||vQ===null)return;let b=0,on=true,hold=0;for(let x=0;x<=24;x+=.05){const rd=b+(on?O.dz:0);clv.push({base:b,read:rd,on});if(on){b+=O.dz*.005*(vQ*1440/400000);if(rd>=1.2){on=false;hold=x}}else if(x-hold>.5&&b<=.3)on=true}}
const clAt=x=>clv[Math.min(clv.length-1,Math.max(0,Math.round((x-6)/.05)))]||{base:0,read:0,on:false};
function flow0(){
 const f=[],rel=[0,0],xo=[0,0];let trap=0,hot=[0,0];
 if(mode>=0){MODES[mode].w.forEach(k=>{if(RT[k])f.push({k,front:t*9,c:k[0]=='s'?'suc':'w',v:1.6})});return{f,rel,xo,trap,hot}}
 if(!O||O.v==='na')return{f,rel,xo,trap,hot,c:null,run:false,up:false,gas:false,f1:false,f2:false,i1:false,i2:false,wait:false};
 const vQ=num(par,'q'),vPfw=num(par,'pfw');
 const C=O.C,k=C.k,h=k=='heat',r=C.path!='f',fi=C.path!='r',gas=k=='gas'&&O.m.inj<=0,c=k=='cl'?clAt(t):null;
 let run=!h&&O.start&&t>3.2,up=run&&t>5.8;if(c&&t>6&&!c.on){run=up=false}
 xo[0]=O.start&&r&&t>2&&!h&&!(c&&!run&&t>6);xo[1]=O.start&&fi&&t>2&&!h;
 const f1=r&&(k=='auto'?O.start:(vQ!==null&&vQ>0)),f2=!h&&fi&&(vQ!==null&&vQ>0);
 const T6=Math.max(0,t-5.8);let fr=[1,1];if(k=='fill'&&O.tr>0&&O.tf>0)fr=[Math.min(1,T6/(8*O.tr/O.tf)),Math.min(1,T6/8)];
 const i1=up&&O.h1.inj>0&&xo[0],i2=up&&O.h2.inj>0&&xo[1];
 const pp=k=='auto'?'mp':'jp',rA=k=='auto'?'mp_recA':'recA',rB=k=='auto'?'mp_recB':'recB';
 if(f1){if(RT['s_'+pp])f.push({k:'s_'+pp,front:1e3,c:'w',v:1.2});[rA,rB].forEach(K=>{if(RT[K])f.push({k:K,front:1e3,c:'w',v:1.2,inj:INJ[K],mf:i1&&k!='fill'?INJ[K]+Math.max(0,t-5.8)*3.2:-1})})}
 if(f2)['fillA','fillB'].forEach(K=>{if(RT[K])f.push({k:K,front:1e3,c:'w',v:1.2+(vQ||0)/1000*1.2,inj:INJ[K],mf:i2&&(k!='fill'||fr[1]>=1)?INJ[K]+Math.max(0,k=='fill'?T6-8:T6)*3.6:-1})});
 if(k=='cl'&&t>6&&!c.on){f.forEach(x=>{if(x.inj!=null)x.mf=c.base>.05?1e3:-1})}
 const seg=(K,i,in_)=>{if(!RT[K])return;const L0=len(K);if(k=='fill')f.push({k:K,front:up?L0*fr[i]:0,c:'d',v:in_?.9:0});else f.push({k:K,front:L0,c:'d',v:in_?.9:0})};
 if(r||(!h&&C.path=='b'))seg('dose1',0,i1);if(fi)seg('dose2',1,i2);
 rel[0]=up&&O.h1.rel>0?1:0;rel[1]=up&&O.h2.rel>0?1:0;if(gas&&up)rel[0]=0;
 if(h)trap=O.overT||!O.rate||O.rate<=0?1:Math.min(1,pmain(t)/O.rate);
 const over=!h&&vPfw!==null&&O.rate!==null&&(O.overT||vPfw>O.rate);hot=[over&&r?1:0,over&&fi?1:0];
 return{f,rel,xo,trap,hot,c,run,up,gas,f1,f2,i1:i1&&fr[0]>=1,i2:i2&&fr[1]>=1,wait:k=='fill'}
}
function pmain(tt){if(!O||O.v==='na')return 0;const k=O.C.k;if(k=='heat')return (O.P0!=null&&O.Pt!=null)?O.P0+(O.Pt-O.P0)*Math.max(0,Math.min(1,(tt-3)/8)):0;if(!O.start||tt<3.2)return 0;const u=Math.min(1,(tt-3.2)/2.6);if(k=='gas'&&O.m.inj<=0)return u*Math.max(0,O.m.P)*(.55+.45*Math.abs(Math.sin(tt*3)));return O.m.P*u}
function phase(){
 if(mode>=0){const m=MODES[mode];return t<5?m.t:m.u}
 if(!O||O.v==='na')return why(cur,par,O,STN)[0];
 const k=O.C.k,b=O.m;
 if(k=='heat')return t<3?'补水结束，加药泵停，切断阀关闭。撬内单向阀到末端切断阀之间的药液被关在管里。':t<11?'管段升温 '+f(Math.min(1,(t-3)/8)*par.dT,1)+'°C，药液膨胀，压力升至 '+f(pmain(t),0)+' psig。':O.overT?'封闭段温度 '+f(O.T1,0)+'°C，超出 70°C 资料范围（不外推），压力约 '+f(O.Pt,0)+' psig。':'封闭段压力约 '+f(O.Pt,0)+' psig，管材耐压 '+f(O.rate,0)+' psig。';
 if(t<2)return '1. 先看启动条件。'+O.ck[0][0]+'：'+O.ck[0][1]+'，要求 '+O.ck[0][2]+'。';
 if(O.startUnknown)return '2. 启动条件参数缺失或待确认（且已有检查项不通过，见右侧说明）。';
 if(!O.start)return '2. 条件不满足，切断阀不开，加药泵不启动，没有药进入主管。';
 if(t<3.2)return '2. 条件满足，先开加药切断阀。';
 if(t<6)return '3. 加药泵启动，压力升到 '+f(pmain(t),0)+' psig，需要顶到 '+f(b.req,1)+' psig。';
 if(k=='gas')return b.inj>0?'4. 气泡较小，泵头仍能顶开单向阀。':'4. 泵头只在压缩气泡，压力不足，药打不出去。';
 if(b.inj<=0)return '4. 压力先达到安全阀设定，安全阀起跳，药全回流药罐。';
 if(k=='fill')return '4. 空管注药中（演示加速，约 1 秒 = '+f(O.tf/8,1)+' 小时）。';
 if(k=='cl'){const c=clAt(t);return c.on?'4. 泵运行中，取样读数 '+f(c.read,2)+' ppm，储罐内 '+f(c.base,2)+' ppm。':'4. 读数到 1.20 停加药泵；药团流走后读数跌回罐内值，再次启泵。'}
 return '4. 单向阀打开，药液进入主管，随水流进储罐。'
}
function S0(){
 const st=flow0();st.red=[];
 for(const x of st.f)if(x.c=='d'){const i=x.k=='dose1'?0:1;if(st.hot[i]&&CKV[x.k]!=null)st.red.push({k:x.k,a:CKV[x.k],b:1e3});if(st.trap&&i&&XV.dose2!=null)st.red.push({k:x.k,a:0,b:XV.dose2,h:Math.max(0,Math.min(1,(st.trap-.4)/.6))})}
 st.blink=st.rel[0]||st.rel[1]?{SKP:'#d5432a'}:{};
 st.see=st.f.some(x=>x.k=='fillA')?['FILT']:[];
 st.full=TANKS.filter(q=>st.f.some(x=>x.inj!=null&&x.mf>=len(x.k)-1&&x.k.slice(-1)==q.g.slice(-1))).map(q=>q.g);
 return st
}
function extraLines(){const o=[];if(mode>=0)return o;if(O.C.path!='f'){o.push('CH-101');if(!S0().f1)o.push('W-201')}if(O.C.path!='r')o.push('CH-102');return o}
function ctlFix(k,i){if(k=='q'&&O.C.path=='r'){i.max=400;i.step=5}}
function followPath(){const r=O.C.path=='r',k=r?'dose1':'dose2',m=r?(O.C.k=='auto'?'mp_recA':'recA'):'fillA';if(!RT[k])return[];if(!RT[m]||INJ[m]==null)return RT[k];const idx=CU[m].findIndex(v=>v>INJ[m]);return idx>=0?RT[k].concat(RT[m].slice(idx)):RT[k]}
/* ===== 标签 ===== */
const EQL=[[[0.5,-10,3.5],'加药撬 SKID-1',9],[[16,-4,10.5],'储罐 A',8],[[16,12,10.5],'储罐 B',8],[[-6,2,2.5],'稳压泵 P-JP',7],[[-6,-2,2.5],'主电动泵 P-M1',7],[[-6,8,3.0],'备用柴油泵 P-M2',7],[[-4,-6,4.0],'过滤器 FLT-1',7]];
const TG={XV1:[[4,-0.3,1.9]],XV2:[[4,-4.4,1.9]],INJ1:[[4,-2,2.0]],INJ2:[[4,-6,2.0]],AT:[[6.5,-2,2.0]],PCVS:[[4,2,2.0]],PCVL:[[4,6,2.0]],FT1:[[1,-2,1.8]],FT2:[[1,-6,1.8]]};
function tags(st){
 const q=[],a=(k,s,c,p)=>q.push([TG[k][0],s,c,p]);
 if(mode<0){
  if(!O||O.v==='na')return q;
  const r=O.C.path!='f'&&O.C.k!='heat',fi=O.C.path!='r';
  if(r){a('INJ1','回流注入点 INJ-1'+(st.i1?'：'+(O.C.path=='b'?f(ppm(O.h1.inj,80,par.sg),2):f(O.C.k=='cl'?O.dz:O.dose,2))+' ppm':st.wait?'：药还没到':'：没有药进来'),st.i1?'dr':'',9.4);a('XV1','切断阀 XV-1 '+(st.xo[0]?'开':'关'),'',5);a('AT',st.c?'在线分析仪 AT-1：'+f(t<6?0:st.c.read,2)+' ppm':'在线分析仪 AT-1（下游 2.5 m）','',8.6);a('PCVS','小回流阀 '+(st.f1?'开':'关，要 120 psig'),st.f1?'':'bad',8.5);a('FT1','主回流流量计 FT-R1','',4)}
  if(fi){a('INJ2',O.C.k=='heat'?'补水注入点 INJ-2':'补水注入点 INJ-2'+(st.i2?'：'+f(ppm(O.h2.inj,O.C.path=='b'?par.q:O.qw,par.sg),2)+' ppm':st.wait?'：药还没到':'：没有药进来'),st.i2?'dr':'',9.3);a('XV2','切断阀 XV-2 '+(st.xo[1]?'开':'关'),'',5);if(O.C.k!='heat')a('FT2','补水流量计 FT-F1','',4)}
  if(st.rel[0]||st.rel[1])q.push([[0.5,-10,2.8],'安全阀 '+f(par.set,0)+' psig 起跳，'+(st.rel[0]&&st.rel[1]?'双泵头':st.rel[0]?'回流泵头':'补水泵头')+'药液回罐','bad',9.2]);
  if(st.gas&&st.up)q.push([[0.5,-10,2.8],'加药泵头气锁，打不出药','bad',9.5]);
  if(st.trap&&RT.dose2)q.push([at('dose2',len('dose2')*.5),O.overT?'封闭段 '+f(pmain(t),0)+' psig / 超 70°C 资料范围':'封闭段 '+f(pmain(t),0)+' psig / 耐压 '+f(O.rate,0),(O.overT||pmain(t)>O.rate)?'bad':'dr',9.6]);
  st.hot.forEach((h,i)=>{const K=i?'dose2':'dose1';if(h&&RT[K]&&CKV[K]!=null)q.push([at(K,CKV[K]+.4),'此段顶着 '+f(par.pfw,0)+' psig，耐压 '+f(O.rate,0),'bad',9.7])});
  if(st.run&&!st.gas)q.push([[0.5,-10,2.2],'加药泵出口 '+f(pmain(t),0)+' psig','dr',8.8]);
 }else{a('PCVS','小回流阀关','',7);a('PCVL','大回流阀关','',7);a('INJ1','INJ-1，这一路不经过','bad',6.5)}
 return q
}
const ID={'1':.0243,'2':.0525,'3':.0779,'4':.1023,'6':.1541,'8':.2027,'10':.2545,'12':.3032};
function flowOf(l){if(mode>=0||!O||O.v==='na'||!ACT.has(l))return null;const F0=L[l].fn;if(F0=='dose'){const h=l=='CH-101'?O.h1:O.h2;return{q:h.inj,p:h.P}}const rw=O.C.path=='b'?80:O.qw;if((onR.fillA&&onR.fillA.has(l))||(onR.fillB&&onR.fillB.has(l))){const both=onR.fillA&&onR.fillB&&onR.fillA.has(l)&&onR.fillB.has(l);return O.C.path=='r'?null:{q:both?par.q:par.q/2,half:!both,p:par.pfw}}if(l=='W-201'||l=='W-202')return{q:rw,p:par.pfw};return null}
function detail(l){const x=L[l],q=flowOf(l),rows=[];if(q){const g=x.fn=='dose';rows.push([g?'本工况药量':'本工况流量',g?(q.q>0?f(q.q*3785.412,q.q<.002?1:0)+' mL/分':'没有流动'):f(q.q,0)+' gpm'+(q.half?'（按两罐平分）':'')]);if(!g&&q.q>0&&ID[x.nps])rows.push(['真实流速',f(q.q*6.309e-5/(.785398*ID[x.nps]*ID[x.nps]),2)+' m/s']);if(g&&q.q>0)rows.push(['真实流速',f(q.q*6.309e-5/(.785398*ID[1]*ID[1])*1000,1)+' mm/s']);rows.push([g?'加药泵出口压力':'注入点压力',f(q.p,0)+' psig'])}return rows}
