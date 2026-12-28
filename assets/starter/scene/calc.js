/* 唯一的计算核心，二维页和三维页共用。先用真实依据替换下面所有数字，每个数字写明来源。 */
/* PAR: 键:[名称, 单位, 最小, 最大, 步长]   D: 默认值   CASES: n 名称, p 与默认值不同的参数, c 可拖动的参数 */
var PAR={dp:['设计压力','psig',50,300,1],head:['泵关死压力','psig',50,300,1],set:['安全阀设定','psig',50,300,1]};
var D={dp:150,head:120,set:140};
var CASES=[
{n:'正常运行（示例）',p:{},c:['head','set','dp']},
{n:'关死压力高于安全阀（示例）',p:{head:160},c:['head','set','dp']}];
var VT={ok:'成功',edge:'临界',fail:'失败'};
function f(x,n){return (Math.round(x*Math.pow(10,n))/Math.pow(10,n)).toFixed(n)}
/* ck 每行：[检查项, 计算值, 要求, ok|edge|fail|note]；总结论取最差的一行，note 只提醒 */
function calc(ci,p,s){
 var o={C:CASES[ci]},ck=[],add=function(a,b,c,l){ck.push([a,b,c,l])};
 o.lift=p.head>p.set;
 add('泵关死压力对安全阀',f(p.head,0)+' psig','≤ '+f(p.set,0)+' psig',o.lift?'fail':p.head>0.9*p.set?'edge':'ok');
 add('安全阀设定对设计压力',f(p.set,0)+' psig','≤ '+f(p.dp,0)+' psig',p.set>p.dp?'fail':'ok');
 var rank={ok:0,note:0,edge:1,fail:2},w=0;ck.forEach(function(c){w=Math.max(w,rank[c[3]])});
 o.ck=ck;o.v=['ok','edge','fail'][w];return o}
/* 返回 [原因, 改法或提醒]；文字里的数字都从 p、o 取，参数一拖就跟着变 */
function why(ci,p,o,s){return o.v=='fail'?['泵关死 '+f(p.head,0)+' psig，安全阀 '+f(p.set,0)+' psig，设计 '+f(p.dp,0)+' psig，不匹配。','改法：核对三个数的来源文件。']:['压力关系成立。','']}
