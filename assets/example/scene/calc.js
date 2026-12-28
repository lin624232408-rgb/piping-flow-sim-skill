/* 示例计算核心（全部采用虚构数据，演示二维与三维共用同一份计算逻辑的写法）。 */
var ST={1:{r:40.0,f:30.0,rn:'CH-101',fn:'CH-102'},2:{r:50.0,f:45.0,rn:'CH-201',fn:'CH-202'}};
var LPM=0.45,GPM=3.785412,Q1=0.001,Q2=0.012,PSUC=0.5,ATM=14.7;
var PAR={
 pfw:['注入点主管压力','psig',0,200,1],
 q:['主管水流量','gpm',0,1500,10],
 hdr:['供水管网压力','psig',95,140,1],
 T:['管道温度','°C',10,70,1],
 dT:['封闭后升温','°C',0,35,1],
 set:['安全阀设定','psig',40,120,1],
 loss:['单向阀+注射器压降（假设）','psi',0,8,0.5],
 sg:['药液比重（假设）','',0.98,1.25,0.01],
 vg:['泵头里的气泡','mL',0,0.3,0.01],
 goal:['储罐目标余氯','ppm',0.1,3,0.1]
};
var D={pfw:40,q:1000,hdr:110,T:40,dT:14,set:60,loss:2,sg:1.12,vg:0,goal:1.0};
var CASES=[
{n:'补水加药，设计工况',path:'f',p:{},c:['pfw','q','set','loss','sg','T']},
{n:'补水，只开一台供水泵',path:'f',p:{q:500},c:['q','pfw','sg','set']},
{n:'两路同时加药',path:'b',p:{},c:['pfw','set','loss','sg','T']},
{n:'回流加药，自动模式',path:'r',k:'auto',p:{pfw:10,q:80},c:['hdr','pfw','sg']},
{n:'回流加药，人工开回流',path:'r',p:{pfw:10,q:80},c:['pfw','q','loss','sg']},
{n:'回流靠在线分析仪控制',path:'r',k:'cl',p:{pfw:10,q:80},c:['goal','sg','q']},
{n:'注入点背压升高超安全阀',path:'f',p:{pfw:65},c:['pfw','set','loss','T']},
{n:'主管压力到设计压力',path:'f',p:{pfw:160},c:['pfw','T','set']},
{n:'加药泵停后，封闭管段晒热',path:'f',k:'heat',p:{T:28,dT:14},c:['dT','T','pfw']},
{n:'第一次投药，管线是空的',path:'b',k:'fill',p:{},c:['pfw','q']},
{n:'泵头里有气泡',path:'r',k:'gas',p:{vg:0.12,q:80},c:['vg','pfw','loss']}
];
/* ---------- 计算 ---------- */
function rating(T){if(T<=20)return 140;if(T<=50)return 140+(90-140)*(T-20)/30;if(T<=70)return 90+(50-90)*(T-50)/20;return 0}
function ppm(qd,qw,sg){return qw>0?qd/qw*0.10*sg*1e6*0.9525:0}
function head(i,p,run,open){var el=i==1?-1.0:-0.5,qs=i==1?Q1:Q2,req=p.pfw+el+p.loss;
 var h={req:req,qs:qs,P:0,inj:0,rel:0};if(!run)return h;
 if(!open||req>p.set){h.P=p.set;h.rel=qs}else{h.P=req;h.inj=qs}return h}
function f(x,n){return (Math.round(x*Math.pow(10,n))/Math.pow(10,n)).toFixed(n)}
function calc(ci,p,s){
 var C=CASES[ci],L=ST[s]||ST[1],k=C.k,r=C.path!='f',fi=C.path!='r',main=C.path=='r'?1:2,ck=[],add=function(a,b,c,l){ck.push([a,b,c,l])};
 var start=true,flowR=p.q;
 if(k=='auto'){start=p.hdr>=120;flowR=start?80:0;add('小回流阀会不会开','管网 '+f(p.hdr,0)+' psig','≥120 psig 才开',start?'ok':'fail')}
 else if(C.path=='r'){start=p.q>=80;add('启动条件：回流流量',f(p.q,0)+' gpm','≥80 gpm',start?'ok':'fail')}
 else{var q=p.q;start=q>=500;add('启动条件：补水流量',f(q,0)+' gpm','≥500 gpm',q<500?'fail':q<550?'edge':'ok')}
 if(C.path=='r'){var fq=k=='auto'?80:p.q,fd=100*Math.pow(fq/2000,2);add('主回流流量计测 '+f(fq,0)+' gpm 压差',f(fd,2)+' inH2O','满量程 100，低于 1% 难测准',fd<1.0?'edge':'ok')}
 var o={C:C,main:main,start:start,overT:p.T>70,rate:rating(p.T)};
 var gasMax=0,gasStop=false,m;
 o.h1=head(1,p,start,r);o.h2=head(2,p,start,fi);m=main==1?o.h1:o.h2;o.m=m;
 if(k=='gas'){var vs=0.05,Ps=ATM+PSUC,Pd=Math.max(Ps+0.1,m.req+ATM);gasMax=vs/(1-Ps/Pd);gasStop=p.vg>0&&p.vg>=gasMax;o.gasMax=gasMax;o.pk=p.vg>vs?Math.min(m.req,Ps*p.vg/(p.vg-vs)-ATM):m.req;
  if(gasStop){m.inj=0;m.rel=0;m.P=o.pk}
  add('气泡体积',f(p.vg,2)+' mL','<'+f(gasMax,3)+' mL（约 '+f(Math.pow(6*gasMax*1000/Math.PI,1/3),1)+' mm 的泡）',gasStop?'fail':'ok')}
 var qw=C.path=='r'?flowR:p.q;o.qw=qw;
 o.dose=ppm(m.inj,qw,p.sg);
 if(k!='heat'){
  var l=m.req>p.set?'fail':m.req>p.set-5?'edge':'ok';add('打进去需要的压力',f(m.req,1)+' psig','安全阀 '+f(p.set,0)+' psig',l);
  if(m.req-PSUC<15)add('加药泵进出口压差',f(m.req-PSUC,1)+' psi','≥15.0 psi','edge');
  add('塑料管件耐压（'+f(p.T,0)+'°C）','主管 '+f(p.pfw,0)+' psig',o.overT?'超出 70°C 资料范围':f(o.rate,0)+' psig',(o.overT||p.pfw>o.rate)?'fail':'ok');
  if(start&&!gasStop&&k!='cl'&&k!='fill'){var d=o.dose;add('注入后余氯',f(d,2)+' ppm','目标 1.0–2.5',d<=0?'fail':(d<1||d>2.5)?'edge':'ok')}
  if(start&&C.path!='b')add('另一个泵头','憋到 '+f(p.set,0)+' psig，经安全阀回罐','应能单独停','note');
 }
 if(k=='cl'){var dz=ppm(Q1,p.q,p.sg);o.stopBase=Math.max(0,1.2-dz);o.maxBase=Math.max(0.3,o.stopBase);o.dz=dz;o.dose=dz;
  add('加药泵开时取样读数','储罐值 + '+f(dz,2)+' ppm','≥1.20 停加药泵','note');
  add('开始反复启停的储罐值',f(o.stopBase,2)+' ppm','目标 '+f(p.goal,1)+' ppm',o.stopBase<p.goal?'edge':'ok');
  add('储罐余氯能到的上限',f(o.maxBase,2)+' ppm','目标 '+f(p.goal,1)+' ppm',p.goal>o.maxBase?'fail':'ok')}
 if(k=='heat'){var P0=p.pfw-0.5+p.loss;o.P0=P0;o.Pt=P0+8.0*p.dT;o.T1=p.T+p.dT;o.overT=o.T1>70;o.rate=rating(o.T1);
  var x=(function(){for(var d=0;d<200;d+=0.05)if(p.T+d>70||P0+8.0*d>rating(p.T+d))return d;return 99})();o.dtMax=x;
  ck=[];add('封闭段压力（升温 '+f(p.dT,0)+'°C）',f(o.Pt,0)+' psig',o.overT?'超出 70°C 资料范围（'+f(o.T1,0)+'°C，不外推）':f(o.rate,0)+' psig（'+f(o.T1,0)+'°C）',(o.overT||o.Pt>o.rate)?'fail':o.Pt>0.8*o.rate?'edge':'ok');
  add('升温多少就超',f(x,1)+' °C','示例夏季日温差 14°C','note');add('封闭段泄压','P&ID 上没有','应有热膨胀泄压途径','note')}
 if(k=='fill'){o.vr=L.r*LPM;o.vf=L.f*LPM;o.tr=o.vr/(Q1*GPM)/60;o.tf=o.vf/(Q2*GPM)/60;o.refill=p.q>0?400000/p.q/60:null;
  add('回流加药管充满（'+f(o.vr,1)+' L）',f(o.tr/24,1)+' 天','应提前灌满','edge');
  add('补水加药管充满（'+f(o.vf,1)+' L）',f(o.tf,1)+' 小时',o.refill!=null?'补满储罐约 '+f(o.refill,1)+' 小时':'当前无补水流量',(o.refill!=null&&o.tf>o.refill)?'fail':'edge')}
 var rank={ok:0,note:0,edge:1,fail:2},w=0;ck.forEach(function(c){w=Math.max(w,rank[c[3]])});
 o.ck=ck;o.v=['ok','edge','fail'][w];o.notes=ck.filter(function(c){return c[3]=='note'}).length;return o}
var VT={ok:'成功',edge:'临界',fail:'失败'};
function why(ci,p,o,s){
 var m=o.m,C=o.C,k=C.k,over=m.req>p.set,overP=o.overT||p.pfw>o.rate;
 var rate=o.overT?'管道温度 '+f(p.T,0)+'°C 超出 70°C 管材资料范围（不外推）。':'主管压力 '+f(p.pfw,0)+' psig，超过塑料管件在 '+f(p.T,0)+'°C 的耐压 '+f(o.rate,0)+' psig。末端单向阀到注射器一段直接承受主管压力。';
 if(k=='heat')return o.v=='fail'?[o.overT?'补水结束，加药泵停，切断阀关闭。封闭段升温 '+f(p.dT,0)+'°C 后达 '+f(o.T1,0)+'°C，超出 70°C 管材资料范围（不外推），压力估算约 '+f(o.Pt,0)+' psig。':'补水结束，加药泵停，切断阀关闭。撬内单向阀到末端切断阀之间的药液被两头关死，受热膨胀无处泄压。升温约 '+f(o.dtMax,1)+'°C 就超耐压，升 '+f(p.dT,0)+'°C 约 '+f(o.Pt,0)+' psig。','改法：给封闭段增加热膨胀泄压阀，或长期停用时排空。本估算按两头关严且无气泡（保守上限）；午后最热时关死当天不会涨压，存在少量气泡也会明显降低压升。']:['升 '+f(p.dT,0)+'°C 时约 '+f(o.Pt,0)+' psig，低于耐压 '+f(o.rate,0)+' psig。','继续升温会超压，允许温升上限约 '+f(o.dtMax,1)+'°C。'];
 if(!o.start){
  if(k=='auto')return ['加药泵不会自动启动。稳压泵到 110 psig 就停，小回流阀要 120 psig 才开，中间差 10 psi，平时没有回流就没有启动信号。','改法：定期人工开回流并写进操作规程，或由工艺调整设定值。'];
  return ['加药泵不启动：主管流量 '+f(o.qw,0)+' gpm，未达到启动值。','这一路此时没有加药。'];}
 if(k=='gas'&&m.inj<=0&&p.vg>=o.gasMax)return ['气锁。泵头单次有效排量很小，压缩 '+f(p.vg,2)+' mL 气泡后压力只到 '+f(Math.max(0,o.pk),0)+' psig，低于所需 '+f(m.req,0)+' psig，单向阀打不开。','改法：泵头加自动排气阀，或加大冲程、降低冲次。'];
 if(overP&&over)return ['药打不进去，管材也有超压风险。'+rate,'泵口最多到安全阀 '+f(p.set,0)+' psig，药全回罐。需降低注入点压力或更换耐压管材并重选泵。'];
 if(overP)return [rate,'调高安全阀无法解决管材耐压不足。'];
 if(over)return ['打不进去。需要 '+f(m.req,1)+' psig，安全阀 '+f(p.set,0)+' psig 先起跳，药全部回流药罐，主管里没有药。','按当前 '+f(p.set,0)+' psig 设定，主管压力超过约 '+f(p.set-p.loss-(o.main==1?-1.0:-0.5),1)+' psig 就无法注入。'];
 if(k=='cl')return p.goal>o.maxBase?['加药泵一开，药从取样点紧上游进来，在线分析仪读数瞬增 '+f(o.dz,2)+' ppm'+(o.dz>=1.2?' 并立刻触及 1.20 停泵值':'，储罐到 '+f(o.stopBase,2)+' ppm 就开始反复启停')+'；罐内最高只能到约 '+f(o.maxBase,2)+' ppm，达不到目标 '+f(p.goal,1)+' ppm。','改法：取样点移到注入点上游或改从储罐取样，再重定启停值。']:['目标不高于 '+f(o.maxBase,2)+' ppm 时控制可维持，但接近上限（约 '+f(o.stopBase,2)+' ppm 起）会频繁启停。','取样点离注入点过近，混合不均会导致读数跳动。'];
 if(k=='fill')return ['加药泵已转，但空管要先灌满。补水加药管约 '+f(o.tf,1)+' 小时（'+(o.refill!=null?'补满储罐约 '+f(o.refill,1)+' 小时':'当前无补水流量')+'），回流加药管约 '+f(o.tr/24,1)+' 天。','改法：首次投用前预先灌满管线并排气，写入开车规程。'];
 if(k=='gas')return ['气泡小于 '+f(o.gasMax,3)+' mL，加药泵头仍能顶开单向阀，但输出流量偏低。','小流量泵头对气泡敏感，需注意排气。'];
 if(m.req-PSUC<15)return ['药能注入，浓度 '+f(o.dose,2)+' ppm，但背压过低，加药泵进出口压差仅 '+f(m.req-PSUC,1)+' psi（低于 15 psi），计量易超投。','改法：在加药泵出口增加背压阀。'];
 if(m.req>p.set-5)return ['还能打进去，但所需 '+f(m.req,1)+' psig 已进入安全阀回座区间，安全阀起跳后可能关不严导致漏回。','留足安全阀回座裕量（示例按 5 psi）。'];
 if(k=='auto')return ['管网达到 '+f(p.hdr,0)+' psig，小回流阀打开产生 80 gpm 回流，加药泵可以启动（浓度 '+f(o.dose,2)+' ppm）；但主回流流量计量程过大，低端压差低于 1% 读数不可靠。','平时稳压泵 110 psig 停泵，只有主泵抬升管网才会回流；建议启泵信号改用小回流支路流量计。'];
 if(C.path=='r'&&o.v=='edge'&&100*Math.pow(o.qw/2000,2)<1.0)return ['药能注入，浓度 '+f(o.dose,2)+' ppm，但主回流流量计量程过大（0–2000 gpm），'+f(o.qw,0)+' gpm 时压差低于满量程 1%，启泵信号不可靠。','改法：改用小回流支路上的小量程流量计作为启动信号。'];
 if(o.v=='edge'){if(p.q<550&&C.path!='r')return ['药能注入，浓度 '+f(o.dose,2)+' ppm。但单台供水泵流量正好压在启动阈值 500 gpm 上，稍有波动就不启动。','改法：将启泵阈值降到 400–450 gpm，或改用供水泵运行联锁信号。'];
  return ['药能注入，浓度 '+f(o.dose,2)+' ppm，不在目标 1.0–2.5 ppm 范围内。','核对药液比重、主管流量和泵冲程。']}
 if(C.path=='b')return ['两路同时打开，两个加药泵头各自独立注入，安全阀不起跳。泵口压力 '+f(o.h1.P,0)+' 与 '+f(o.h2.P,0)+' psig，补水侧浓度 '+f(o.dose,2)+' ppm。','两路同时运行时双头均可正常工作。'];
 return ['药已注入。加药泵出口 '+f(m.P,1)+' psig，低于安全阀 '+f(p.set,0)+' psig，注入后浓度 '+f(o.dose,2)+' ppm。','提醒：单路加药时另一个未开阀的泵头会从安全阀回罐。']}
