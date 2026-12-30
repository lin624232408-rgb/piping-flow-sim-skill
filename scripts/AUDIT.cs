// Pre-pack 0.15 m piping route envelope auditor.
// Samples every route segment every 0.15 m (and every vertex) and verifies the flow core stays within
// pipe/elbow/fitting walls (excess > 0.04 m fails packaging). Zero external dependencies.
using System;using System.IO;using System.Text;using System.Collections.Generic;using System.Globalization;

public class AuditSeg{public double ax,ay,az,bx,by,bz,r,mnx,mny,mnz,mxx,mxy,mxz;}
public class AuditBox{public double mnx,mny,mnz,mxx,mxy,mxz;}
public class AuditIssue{public string route,reason;public double station,excess,tol,x,y,z;public int violations;}
public class AuditResult{public int routesChecked,samplesChecked,failedRoutes;public double worstExcess;public string worstRoute;public List<AuditIssue> issues=new List<AuditIssue>();}

public static class RouteAudit{
 static void SkipWs(string s,ref int i){while(i<s.Length&&(s[i]==' '||s[i]=='\t'||s[i]=='\r'||s[i]=='\n'))i++;}
 static string ReadStr(string s,ref int i){
  SkipWs(s,ref i);if(i>=s.Length||s[i]!='"')throw new Exception("JSON string expected at "+i);i++;
  var sb=new StringBuilder();
  while(i<s.Length){char ch=s[i++];if(ch=='\\'){if(i<s.Length)sb.Append(s[i++]);}else if(ch=='"')break;else sb.Append(ch);}
  return sb.ToString();
 }
 static double ReadNum(string s,ref int i){
  SkipWs(s,ref i);int st=i;
  while(i<s.Length&&((s[i]>='0'&&s[i]<='9')||s[i]=='-'||s[i]=='+'||s[i]=='.'||s[i]=='e'||s[i]=='E'))i++;
  return double.Parse(s.Substring(st,i-st),CultureInfo.InvariantCulture);
 }
 static List<double> ReadNumArr(string s,ref int i){
  SkipWs(s,ref i);if(i>=s.Length||s[i]!='[')throw new Exception("JSON array expected at "+i);i++;
  var list=new List<double>();SkipWs(s,ref i);
  if(i<s.Length&&s[i]==']'){i++;return list;}
  while(i<s.Length){list.Add(ReadNum(s,ref i));SkipWs(s,ref i);if(i<s.Length&&s[i]==','){i++;continue;}if(i<s.Length&&s[i]==']'){i++;break;}throw new Exception("JSON array sep expected at "+i);}
  return list;
 }
 static Dictionary<string,List<double>> ParseMapOfNumArrays(string s){
  var map=new Dictionary<string,List<double>>();if(string.IsNullOrWhiteSpace(s))return map;
  int i=0;SkipWs(s,ref i);if(i>=s.Length||s[i]!='{')return map;i++;SkipWs(s,ref i);
  if(i<s.Length&&s[i]=='}')return map;
  while(i<s.Length){
   string key=ReadStr(s,ref i);SkipWs(s,ref i);if(i<s.Length&&s[i]==':')i++;
   map[key]=ReadNumArr(s,ref i);SkipWs(s,ref i);
   if(i<s.Length&&s[i]==','){i++;continue;}if(i<s.Length&&s[i]=='}')break;
  }
  return map;
 }
 static List<AuditSeg> ParseTubes(string s){
  var segs=new List<AuditSeg>();if(string.IsNullOrWhiteSpace(s))return segs;
  int i=0;SkipWs(s,ref i);if(i>=s.Length||s[i]!='[')return segs;i++;SkipWs(s,ref i);
  if(i<s.Length&&s[i]==']')return segs;
  while(i<s.Length){
   SkipWs(s,ref i);if(i>=s.Length||s[i]==']')break;
   if(s[i]!='[')throw new Exception("Tube entry expected at "+i);i++;
   ReadStr(s,ref i);SkipWs(s,ref i);if(i<s.Length&&s[i]==',')i++;
   double rad=ReadNum(s,ref i);SkipWs(s,ref i);if(i<s.Length&&s[i]==',')i++;
   var pts=ReadNumArr(s,ref i);SkipWs(s,ref i);if(i<s.Length&&s[i]==']')i++;
   for(int k=3;k+2<pts.Count;k+=3){
    var g=new AuditSeg{ax=pts[k-3],ay=pts[k-2],az=pts[k-1],bx=pts[k],by=pts[k+1],bz=pts[k+2],r=rad};
    g.mnx=Math.Min(g.ax,g.bx)-rad;g.mxx=Math.Max(g.ax,g.bx)+rad;
    g.mny=Math.Min(g.ay,g.by)-rad;g.mxy=Math.Max(g.ay,g.by)+rad;
    g.mnz=Math.Min(g.az,g.bz)-rad;g.mxz=Math.Max(g.az,g.bz)+rad;
    segs.Add(g);
   }
   SkipWs(s,ref i);if(i<s.Length&&s[i]==','){i++;continue;}if(i<s.Length&&s[i]==']')break;
  }
  return segs;
 }
 static List<AuditBox> ParseFittings(string s){
  var boxes=new List<AuditBox>();if(string.IsNullOrWhiteSpace(s))return boxes;
  int i=0;SkipWs(s,ref i);if(i>=s.Length||s[i]!='[')return boxes;i++;SkipWs(s,ref i);
  if(i<s.Length&&s[i]==']')return boxes;
  while(i<s.Length){
   SkipWs(s,ref i);if(i>=s.Length||s[i]==']')break;
   var b=ReadNumArr(s,ref i);
   if(b.Count>=6)boxes.Add(new AuditBox{mnx=b[0],mny=b[1],mnz=b[2],mxx=b[3],mxy=b[4],mxz=b[5]});
   SkipWs(s,ref i);if(i<s.Length&&s[i]==','){i++;continue;}if(i<s.Length&&s[i]==']')break;
  }
  return boxes;
 }
 static double MinExcess(double px,double py,double pz,double rCore,List<AuditSeg> segs,List<AuditBox> boxes){
  double best=1e18;
  for(int i=0;i<segs.Count;i++){
   var g=segs[i];
   double pad=best+rCore;
   if(px<g.mnx-pad||px>g.mxx+pad||py<g.mny-pad||py>g.mxy+pad||pz<g.mnz-pad||pz>g.mxz+pad)continue;
   double abx=g.bx-g.ax,aby=g.by-g.ay,abz=g.bz-g.az,l2=abx*abx+aby*aby+abz*abz;
   double u=l2>1e-12?Math.Max(0.0,Math.Min(1.0,((px-g.ax)*abx+(py-g.ay)*aby+(pz-g.az)*abz)/l2)):0.0;
   double dx=px-(g.ax+u*abx),dy=py-(g.ay+u*aby),dz=pz-(g.az+u*abz);
   double ex=Math.Max(0.0,Math.Sqrt(dx*dx+dy*dy+dz*dz)+rCore-g.r);
   if(ex<best){best=ex;if(best<=1e-6)return 0.0;}
  }
  for(int i=0;i<boxes.Count;i++){
   var b=boxes[i];
   double pad=best+rCore;
   if(px<b.mnx-pad||px>b.mxx+pad||py<b.mny-pad||py>b.mxy+pad||pz<b.mnz-pad||pz>b.mxz+pad)continue;
   double dcx=px<b.mnx?b.mnx-px:(px>b.mxx?px-b.mxx:0.0);
   double dcy=py<b.mny?b.mny-py:(py>b.mxy?py-b.mxy:0.0);
   double dcz=pz<b.mnz?b.mnz-pz:(pz>b.mxz?pz-b.mxz:0.0);
   double dsx=Math.Max(0.0,Math.Max((b.mnx+rCore)-px,px-(b.mxx-rCore)));
   double dsy=Math.Max(0.0,Math.Max((b.mny+rCore)-py,py-(b.mxy-rCore)));
   double dsz=Math.Max(0.0,Math.Max((b.mnz+rCore)-pz,pz-(b.mxz-rCore)));
   // A pipe crosses one axial face of a fitting box while staying inside the two transverse walls.
   double ex0=Math.Sqrt(dcx*dcx+dsy*dsy+dsz*dsz);
   double ex1=Math.Sqrt(dsx*dsx+dcy*dcy+dsz*dsz);
   double ex2=Math.Sqrt(dsx*dsx+dsy*dsy+dcz*dcz);
   double ex=Math.Min(ex0,Math.Min(ex1,ex2));
   if(ex<best){best=ex;if(best<=1e-6)return 0.0;}
  }
  return best;
 }
 public static AuditResult Check(string tubesJson,string fittingsJson,string routesJson,string routeRadsJson,double stepM,double maxExcessM){
  return Check(tubesJson,fittingsJson,routesJson,routeRadsJson,stepM,maxExcessM,0.0,0.78,false);
 }
 public static AuditResult Check(string tubesJson,string fittingsJson,string routesJson,string routeRadsJson,double stepM,double maxExcessM,double relOdFactor){
  return Check(tubesJson,fittingsJson,routesJson,routeRadsJson,stepM,maxExcessM,relOdFactor,0.78,false);
 }
 public static AuditResult Check(string tubesJson,string fittingsJson,string routesJson,string routeRadsJson,double stepM,double maxExcessM,double relOdFactor,double coreFactor,bool requireRads){
  var res=new AuditResult();
  var routes=ParseMapOfNumArrays(routesJson);
  if(routes.Count==0)return res;
  var segs=ParseTubes(tubesJson);
  var boxes=ParseFittings(fittingsJson);
  var rads=ParseMapOfNumArrays(routeRadsJson);
  if(stepM<=0)stepM=0.15;
  if(coreFactor<=0)coreFactor=0.78;
  foreach(var kv in routes){
   var pts=kv.Value;int n=pts.Count/3;if(n<2)continue;
   res.routesChecked++;
   List<double> rr=null;rads.TryGetValue(kv.Key,out rr);
   if(requireRads){
    bool badRad=(rr==null||rr.Count!=n);
    if(!badRad){for(int j=0;j<n;j++)if(rr[j]<=0){badRad=true;break;}}
    if(badRad){
     res.failedRoutes++;
     res.issues.Add(new AuditIssue{route=kv.Key,reason="missing_or_mismatched_route_rads",station=0,excess=999,tol=0,x=pts[0],y=pts[1],z=pts[2],violations=1});
     if(999>res.worstExcess){res.worstExcess=999;res.worstRoute=kv.Key;}
     continue;
    }
   }
   double cum=0,maxEx=0;
   double worstMargin=-1e9,vex=0,vtol=maxExcessM,vx=0,vy=0,vz=0,vs=0;int viol=0;
   for(int i=1;i<n;i++){
    double ax=pts[(i-1)*3],ay=pts[(i-1)*3+1],az=pts[(i-1)*3+2];
    double bx=pts[i*3],by=pts[i*3+1],bz=pts[i*3+2];
    double ra=(rr!=null&&i-1<rr.Count)?rr[i-1]:0.0;
    double rb=(rr!=null&&i<rr.Count)?rr[i]:ra;
    double segL=Math.Sqrt((bx-ax)*(bx-ax)+(by-ay)*(by-ay)+(bz-az)*(bz-az));
    int steps=Math.Max(1,(int)Math.Ceiling(segL/stepM));
    int s0=(i==1)?0:1;
    for(int k=s0;k<=steps;k++){
     double u=(double)k/steps;
     double px=ax+(bx-ax)*u,py=ay+(by-ay)*u,pz=az+(bz-az)*u;
     double rc=ra+(rb-ra)*u;
     res.samplesChecked++;
     double ex=MinExcess(px,py,pz,rc,segs,boxes);
     double tol=maxExcessM;
     if(rc>0){
      double pipeOd=2.0*rc/coreFactor;
      tol=Math.Min(maxExcessM,Math.Max(0.008,0.25*pipeOd));
      if(relOdFactor>0)tol=Math.Max(tol,relOdFactor*pipeOd);
     }
     if(ex>maxEx)maxEx=ex;
     if(ex>tol){
      viol++;
      double margin=ex-tol;
      if(margin>worstMargin){worstMargin=margin;vex=ex;vtol=tol;vx=px;vy=py;vz=pz;vs=cum+segL*u;}
     }
    }
    cum+=segL;
   }
   if(maxEx>res.worstExcess){res.worstExcess=maxEx;res.worstRoute=kv.Key;}
   if(viol>0){
    res.failedRoutes++;
    res.issues.Add(new AuditIssue{route=kv.Key,reason="wall_excess",station=vs,excess=vex,tol=vtol,x=vx,y=vy,z=vz,violations=viol});
   }
  }
  return res;
 }
}
