using System;using System.IO;using System.Text;using System.Linq;using System.Collections.Generic;using System.Globalization;using System.Text.RegularExpressions;
public class V{public double x,y,z;public V(double a,double b,double c){x=a;y=b;z=c;}
 public double this[int i]{get{return i==0?x:i==1?y:z;}set{if(i==0)x=value;else if(i==1)y=value;else z=value;}}
 public static V operator+(V a,V b){return new V(a.x+b.x,a.y+b.y,a.z+b.z);} public static V operator-(V a,V b){return new V(a.x-b.x,a.y-b.y,a.z-b.z);} public static V operator*(V a,double k){return new V(a.x*k,a.y*k,a.z*k);}
 public double Dot(V b){return x*b.x+y*b.y+z*b.z;} public double Len(){return Math.Sqrt(Dot(this));} public V C(){return new V(x,y,z);}
 public override string ToString(){return string.Format(CultureInfo.InvariantCulture,"{0:0.000},{1:0.000},{2:0.000}",x,y,z);}}
public class Comp{public int id;public string line,name,kind,sizeRaw;public double nps,od;public float[] t;public double[] mn=new double[3],mx=new double[3];public bool pipe;public V a,b;public double r;public List<V> ports=new List<V>();public List<int> pax=new List<int>();public List<Edge> con=new List<Edge>();}
public class Edge{public Comp a,b;public V p;public int id;}
public class Rt{public List<V> p=new List<V>();public List<string> lines=new List<string>();public double len;public string err;public List<double> od=new List<double>();public V dirStart,dirEnd;}
public static class NET{
 public static List<Comp> C=new List<Comp>();public static List<Comp> S=new List<Comp>();public static List<Edge> E=new List<Edge>();
 public static int TotalItems=0,RecognizedItems=0,SupportItems=0,UnrecognizedItems=0,DummyLegItems=0;
 public static List<string> UnrecognizedSamples=new List<string>();
 public static List<string> DummyLegSamples=new List<string>();
 static double lastGap=0.008;
 // Complete ASME B36.10M / ISO 6708 NPS <-> DN <-> OD (mm) table
 static readonly double[,] NPS_TBL={
  {0.125,10.3},{0.25,13.7},{0.375,17.1},{0.5,21.3},{0.75,26.7},{1,33.4},{1.25,42.2},{1.5,48.3},
  {2,60.3},{2.5,73.0},{3,88.9},{3.5,101.6},{4,114.3},{5,141.3},{6,168.3},{8,219.1},
  {10,273.0},{12,323.8},{14,355.6},{16,406.4},{18,457.2},{20,508.0},{22,558.8},{24,609.6},
  {26,660.4},{28,711.2},{30,762.0},{32,812.8},{34,863.6},{36,914.4},{38,965.2},{40,1016.0},
  {42,1066.8},{44,1117.6},{46,1168.4},{48,1219.2}};
 static readonly double[,] DN_TBL={
  {6,10.3,0.125},{8,13.7,0.25},{10,17.1,0.375},{15,21.3,0.5},{20,26.7,0.75},{25,33.4,1},{32,42.2,1.25},{40,48.3,1.5},
  {50,60.3,2},{65,73.0,2.5},{80,88.9,3},{90,101.6,3.5},{100,114.3,4},{125,141.3,5},{150,168.3,6},{200,219.1,8},
  {250,273.0,10},{300,323.8,12},{350,355.6,14},{400,406.4,16},{450,457.2,18},{500,508.0,20},{550,558.8,22},{600,609.6,24},
  {650,660.4,26},{700,711.2,28},{750,762.0,30},{800,812.8,32},{850,863.6,34},{900,914.4,36},{950,965.2,38},{1000,1016.0,40},
  {1050,1066.8,42},{1100,1117.6,44},{1150,1168.4,46},{1200,1219.2,48}};
 static double OdFromNps(double n){
  for(int i=0;i<NPS_TBL.GetLength(0);i++)if(Math.Abs(NPS_TBL[i,0]-n)<0.01)return NPS_TBL[i,1]/1000.0;
  if(n>=14)return n*25.4/1000.0;
  return 0;
 }
 static bool OdFromDn(int dn,out double odM,out double npsEq){
  for(int i=0;i<DN_TBL.GetLength(0);i++){if((int)DN_TBL[i,0]==dn){odM=DN_TBL[i,1]/1000.0;npsEq=DN_TBL[i,2];return true;}}
  if(dn>1200){odM=dn*1.016/1000.0;npsEq=dn/25.0;return true;}
  odM=0;npsEq=0;return false;
 }
 static bool ParseNpsNum(string vStr,out double r){
  r=0;if(string.IsNullOrEmpty(vStr))return false;vStr=vStr.Trim();
  if(vStr.Contains("/")){
   var w=Regex.Match(vStr,@"^(?:(\d+)[ \-])?(\d+)/(\d+)$");
   if(!w.Success)return false;
   double z=w.Groups[1].Success?double.Parse(w.Groups[1].Value,CultureInfo.InvariantCulture):0;
   double den=double.Parse(w.Groups[3].Value,CultureInfo.InvariantCulture);if(den<=0)return false;
   r=z+double.Parse(w.Groups[2].Value,CultureInfo.InvariantCulture)/den;return true;
  }
  return double.TryParse(vStr,NumberStyles.Any,CultureInfo.InvariantCulture,out r);
 }
 // Recognizes imperial (2"-, 1-1/2"-, 2IN-, 6"x4"-), metric (DN50-, DN 150-, DN150xDN100-, 50MM-). Never passes DN to OdFromNps!
 public static bool ParseSize(string s,out double nps,out double odM,out string raw){
  nps=0;odM=0;raw="";
  if(string.IsNullOrEmpty(s))return false;
  // 0a. Metric reducer/spec-break prefix: DN150xDN100-, DN150x100-
  var mDnR=Regex.Match(s,@"^DN\s*(\d+)\s*[xX\u00D7]\s*(?:DN\s*)?(\d+)-",RegexOptions.IgnoreCase);
  if(mDnR.Success){
   int dn1=int.Parse(mDnR.Groups[1].Value,CultureInfo.InvariantCulture);
   int dn2=int.Parse(mDnR.Groups[2].Value,CultureInfo.InvariantCulture);
   double od1,np1,od2,np2;
   if(OdFromDn(dn1,out od1,out np1)&&OdFromDn(dn2,out od2,out np2)){
    odM=Math.Max(od1,od2);nps=Math.Max(np1,np2);raw="DN"+dn1+"xDN"+dn2;return true;
   }
   return false;
  }
  // 0b. Imperial reducer/spec-break prefix: 6"x4"-, 6x4"-, 6INx4IN-
  var mInR=Regex.Match(s,@"^([\d./\- ]+)\s*(?:""|IN(?:CH)?)?\s*[xX\u00D7]\s*([\d./\- ]+)\s*(?:""|IN(?:CH)?)-",RegexOptions.IgnoreCase);
  if(mInR.Success){
   double r1,r2;
   if(ParseNpsNum(mInR.Groups[1].Value,out r1)&&ParseNpsNum(mInR.Groups[2].Value,out r2)){
    double o1=OdFromNps(r1),o2=OdFromNps(r2);
    if(o1>0&&o2>0){odM=Math.Max(o1,o2);nps=Math.Max(r1,r2);raw=mInR.Groups[1].Value.Trim()+"\"x"+mInR.Groups[2].Value.Trim()+"\"";return true;}
   }
   return false;
  }
  // 1. Metric DN prefix: DN50-, DN 150-
  var mDn=Regex.Match(s,@"^DN\s*(\d+)-",RegexOptions.IgnoreCase);
  if(mDn.Success){
   int dn=int.Parse(mDn.Groups[1].Value,CultureInfo.InvariantCulture);
   if(OdFromDn(dn,out odM,out nps)){raw="DN"+dn;return true;}
   return false;
  }
  // 2. Metric MM prefix: 50MM-, 60.3MM-
  var mMm=Regex.Match(s,@"^(\d+(?:\.\d+)?)\s*MM-",RegexOptions.IgnoreCase);
  if(mMm.Success){
   double v=double.Parse(mMm.Groups[1].Value,CultureInfo.InvariantCulture);
   int iv=(int)Math.Round(v);
   if(Math.Abs(v-iv)<1e-6&&OdFromDn(iv,out odM,out nps)){raw="DN"+iv;return true;}
   if(v>=6.0){odM=v/1000.0;nps=v/25.4;raw=mMm.Groups[1].Value+"mm";return true;}
   return false;
  }
  // 3. Imperial prefix: 2"-, 1-1/2"-, 2IN-, 2INCH-
  var mIn=Regex.Match(s,@"^([\d./\- ]+)\s*(?:""|IN(?:CH)?)-",RegexOptions.IgnoreCase);
  if(!mIn.Success)return false;
  var vStr=mIn.Groups[1].Value.Trim();
  double r;
  if(!ParseNpsNum(vStr,out r))return false;
  odM=OdFromNps(r);
  if(odM<=0)return false;
  nps=r;raw=vStr+"\"";return true;
 }
 public static void Reset(){C.Clear();S.Clear();E.Clear();TotalItems=0;RecognizedItems=0;SupportItems=0;UnrecognizedItems=0;DummyLegItems=0;UnrecognizedSamples.Clear();DummyLegSamples.Clear();lastGap=0.008;}
 static bool IsSupport(string name,string kind){
  return Regex.IsMatch(name+"|"+kind,@"(?i)\b(Support|Hanger|Shoe|Guide|Clamp|U-?Bolt|Spring|Trunnion|Anchor|PipeSupport|DummyLeg|Dummy_Leg|SUP)\b");
 }
 static bool IsExplicitSupportKind(string kind){
  if(string.IsNullOrEmpty(kind))return false;
  return Regex.IsMatch(kind,@"(?i)\b(PipeSupport|DummyLeg|Dummy_Leg|Trunnion|Hanger|Shoe|Guide|Clamp|U-?Bolt|Spring|Anchor)\b");
 }
 static bool IsBlind(Comp c){
  return c.kind.IndexOf("Blind",StringComparison.OrdinalIgnoreCase)>=0||c.kind.Equals("Plug",StringComparison.OrdinalIgnoreCase)||c.kind.Equals("Cap",StringComparison.OrdinalIgnoreCase);
 }
 static bool IsInlineWafer(Comp c){
  if(IsBlind(c))return false;
  return Regex.IsMatch(c.kind+"|"+c.name,@"(?i)(Spacer|Spectacle|Orifice|Paddle|Gasket|Wafer|SpecBreak|Spec_Break|Transition|Swage|Reducer)");
 }
 static bool IsMainPipeOrElbow(Comp c){
  return c.pipe||c.kind.StartsWith("90")||c.kind.StartsWith("45")||c.kind.IndexOf("Elbow",StringComparison.OrdinalIgnoreCase)>=0||c.kind.IndexOf("Bend",StringComparison.OrdinalIgnoreCase)>=0||c.kind.IndexOf("Tee",StringComparison.OrdinalIgnoreCase)>=0;
 }
 public static void Load(string f,string ln){using(var r=new BinaryReader(new FileStream(f,FileMode.Open,FileAccess.Read,FileShare.ReadWrite),Encoding.UTF8)){while(r.BaseStream.Position<r.BaseStream.Length){var c=new Comp();c.name=r.ReadString();int n=r.ReadInt32();var b=r.ReadBytes(n*4);c.t=new float[n];Buffer.BlockCopy(b,0,c.t,0,n*4);if(n==0||c.name.Contains("Operation Volume"))continue;c.line=ln;TotalItems++;
   for(int k=0;k<3;k++){c.mn[k]=1e9;c.mx[k]=-1e9;}for(int i=0;i<n;i++){int k=i%3;c.mn[k]=Math.Min(c.mn[k],c.t[i]);c.mx[k]=Math.Max(c.mx[k],c.t[i]);}
   var p=c.name.Split('|');c.kind=p.Length>1?Regex.Replace(p[1],@"-\d+$",""):"";
   if(IsExplicitSupportKind(c.kind)){SupportItems++;S.Add(c);continue;}
   double nps,od;string raw;
   if(!ParseSize(c.name,out nps,out od,out raw)){
    if(IsSupport(c.name,c.kind)){SupportItems++;S.Add(c);}
    else{UnrecognizedItems++;if(UnrecognizedSamples.Count<15&&!UnrecognizedSamples.Contains(c.name))UnrecognizedSamples.Add(c.name);}
    continue;
   }
   RecognizedItems++;c.nps=nps;c.od=od;c.sizeRaw=raw;c.id=C.Count;C.Add(c);c.pipe=c.kind=="Pipe"||c.kind=="Nipple";if(c.pipe)Pipe(c);if(!c.pipe||c.kind=="Nipple")Ports(c);}}}
 static void Pipe(Comp c){double[] e={c.mx[0]-c.mn[0],c.mx[1]-c.mn[1],c.mx[2]-c.mn[2]};int ax=-1;double best=1e9;
   for(int k=0;k<3;k++){int u=(k+1)%3,v=(k+2)%3;double q=Math.Abs(e[u]-c.od)+Math.Abs(e[v]-c.od);if(q<c.od*.12){ // ring test
      int on=0,tot=c.t.Length/3;for(int i=0;i<tot;i++){double w=c.t[i*3+k];if(w-c.mn[k]<.0006||c.mx[k]-w<.0006)on++;}double sc=q+(1-(double)on/tot);if(sc<best){best=sc;ax=k;}}}
   if(ax>=0){
    int u=(ax+1)%3,v=(ax+2)%3,nt=c.t.Length/3;
    double band=Math.Min(e[ax]*0.2,Math.Max(0.004,c.od*0.03));
    double aMin=1e9,aMax=-1e9,u0a=1e9,u1a=-1e9,v0a=1e9,v1a=-1e9;int ca=0;
    double bMin=1e9,bMax=-1e9,u0b=1e9,u1b=-1e9,v0b=1e9,v1b=-1e9;int cb=0;
    for(int i=0;i<nt;i++){
     double w=c.t[i*3+ax],pu=c.t[i*3+u],pv=c.t[i*3+v];
     if(w-c.mn[ax]<=band){ca++;if(w<aMin)aMin=w;if(w>aMax)aMax=w;if(pu<u0a)u0a=pu;if(pu>u1a)u1a=pu;if(pv<v0a)v0a=pv;if(pv>v1a)v1a=pv;}
     if(c.mx[ax]-w<=band){cb++;if(w<bMin)bMin=w;if(w>bMax)bMax=w;if(pu<u0b)u0b=pu;if(pu>u1b)u1b=pu;if(pv<v0b)v0b=pv;if(pv>v1b)v1b=pv;}
    }
    double ra=((u1a-u0a)+(v1a-v0a))/4.0,rb=((u1b-u0b)+(v1b-v0b))/4.0;
    if(ca>=4&&cb>=4&&ra>c.od*0.35&&rb>c.od*0.35){
     c.a=new V(0,0,0);c.b=new V(0,0,0);
     c.a[ax]=(aMin+aMax)/2.0;c.a[u]=(u0a+u1a)/2.0;c.a[v]=(v0a+v1a)/2.0;
     c.b[ax]=(bMin+bMax)/2.0;c.b[u]=(u0b+u1b)/2.0;c.b[v]=(v0b+v1b)/2.0;
     c.r=(ra+rb)/2.0;return;
    }
    var m=new V((c.mn[0]+c.mx[0])/2,(c.mn[1]+c.mx[1])/2,(c.mn[2]+c.mx[2])/2);c.a=m.C();c.b=m.C();c.a[ax]=c.mn[ax];c.b[ax]=c.mx[ax];c.r=(e[u]+e[v])/4;return;
   }
   // PCA
   int n=c.t.Length/3;var o=new V(0,0,0);for(int i=0;i<n;i++)o=o+new V(c.t[i*3],c.t[i*3+1],c.t[i*3+2]);o=o*(1.0/n);var M=new double[3,3];for(int i=0;i<n;i++){double[] d={c.t[i*3]-o.x,c.t[i*3+1]-o.y,c.t[i*3+2]-o.z};for(int a=0;a<3;a++)for(int b=0;b<3;b++)M[a,b]+=d[a]*d[b];}
   var x=new V(e[0]+.01,e[1]+.013,e[2]+.017);// sign: use max corr
   if(M[0,1]<0&&Math.Abs(M[0,1])>1e-6)x.y=-x.y;if(M[0,2]<0&&Math.Abs(M[0,2])>1e-6)x.z=-x.z;for(int i=0;i<200;i++){var y=new V(M[0,0]*x.x+M[0,1]*x.y+M[0,2]*x.z,M[1,0]*x.x+M[1,1]*x.y+M[1,2]*x.z,M[2,0]*x.x+M[2,1]*x.y+M[2,2]*x.z);double L=y.Len();if(L==0)break;x=y*(1/L);}
   double lo=1e9,hi=-1e9;for(int i=0;i<n;i++){double s=(new V(c.t[i*3],c.t[i*3+1],c.t[i*3+2])-o).Dot(x);lo=Math.Min(lo,s);hi=Math.Max(hi,s);}c.a=o+x*lo;c.b=o+x*hi;c.r=c.od/2;c.kind+="*";}
 static V Ring(Comp a,Comp b){double od=Math.Min(a.od,b.od),th=Math.Max(.01,od*.1);var m=new double[3];var M=new double[3];for(int k=0;k<3;k++){m[k]=Math.Max(a.mn[k],b.mn[k])-th;M[k]=Math.Min(a.mx[k],b.mx[k])+th;}
   Func<Comp,List<V>> sel=c=>{var h=new Dictionary<string,V>();for(int i=0;i<c.t.Length;i+=3){bool ok=true;for(int k=0;k<3&&ok;k++)if(c.t[i+k]<m[k]||c.t[i+k]>M[k])ok=false;if(!ok)continue;var v=new V(c.t[i],c.t[i+1],c.t[i+2]);h[v.ToString()]=v;}return h.Values.ToList();};
   var A=sel(a);var B=sel(b);if(A.Count>4000||B.Count>4000)return null;var s=new V(0,0,0);int n=0;double[] lo={1e9,1e9,1e9},hi={-1e9,-1e9,-1e9};foreach(var p in A){bool hit=false;foreach(var q in B)if((p-q).Len()<th){hit=true;break;}if(hit){n++;for(int k=0;k<3;k++){lo[k]=Math.Min(lo[k],p[k]);hi[k]=Math.Max(hi[k],p[k]);}}}
   if(n<6)return null;double ex=0;for(int k=0;k<3;k++)ex=Math.Max(ex,hi[k]-lo[k]);if(ex<od*.7)return null;return new V((lo[0]+hi[0])/2,(lo[1]+hi[1])/2,(lo[2]+hi[2])/2);}
 static bool Elb(Comp c){int n=c.t.Length/3;double[] e={c.mx[0]-c.mn[0],c.mx[1]-c.mn[1],c.mx[2]-c.mn[2]};int w=0;for(int k=1;k<3;k++)if(e[k]<e[w])w=k;int u=(w+1)%3,v=(w+2)%3;if(Math.Abs(e[u]-e[v])>.03*e[u]||Math.Abs(e[w]-c.od)>.08*c.od)return false;double R=e[w]/2;int bs=-1;V b1=null,b2=null;
   for(int q=0;q<4;q++){bool um=(q&1)==1,vm=(q&2)==2;var p1=new V(0,0,0);p1[w]=(c.mn[w]+c.mx[w])/2;var p2=p1.C();p1[u]=um?c.mn[u]:c.mx[u];p1[v]=vm?c.mx[v]-R:c.mn[v]+R;p2[v]=vm?c.mn[v]:c.mx[v];p2[u]=um?c.mx[u]-R:c.mn[u]+R;int a=0,b=0;for(int i=0;i<n;i++){var z=new V(c.t[i*3],c.t[i*3+1],c.t[i*3+2]);if(Math.Abs(z[u]-p1[u])<.004&&(z-p1).Len()<R*1.1)a++;if(Math.Abs(z[v]-p2[v])<.004&&(z-p2).Len()<R*1.1)b++;}if(Math.Min(a,b)>bs){bs=Math.Min(a,b);b1=p1;b2=p2;}}
   if(bs<6)return false;c.ports.Add(b1);c.pax.Add(u);c.ports.Add(b2);c.pax.Add(v);c.r=R;return true;}
 static void Ports(Comp c){if(c.kind.StartsWith("90")){Elb(c);return;}int n=c.t.Length/3;for(int k=0;k<3;k++)for(int s=0;s<2;s++){double w=s==0?c.mn[k]:c.mx[k];int u=(k+1)%3,v=(k+2)%3;double u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;int cnt=0;for(int i=0;i<n;i++)if(Math.Abs(c.t[i*3+k]-w)<.0006){cnt++;double a=c.t[i*3+u],b=c.t[i*3+v];u0=Math.Min(u0,a);u1=Math.Max(u1,a);v0=Math.Min(v0,b);v1=Math.Max(v1,b);}
   if(cnt>12&&u1-u0>c.od*.4&&Math.Abs((u1-u0)-(v1-v0))<.06*(u1-u0)+.001){var p=new V(0,0,0);p[k]=w;p[u]=(u0+u1)/2;p[v]=(v0+v1)/2;c.ports.Add(p);c.pax.Add(k);}}}
 static V Proj(Comp c,V p){var d=c.b-c.a;double L=d.Len();if(L<1e-6)return c.a.C();d=d*(1/L);double s=Math.Max(0,Math.Min(L,(p-c.a).Dot(d)));return c.a+d*s;}
 public static void Link(double g){lastGap=g;E.Clear();foreach(var c in C)c.con.Clear();for(int i=0;i<C.Count;i++){var a=C[i];for(int j=i+1;j<C.Count;j++){var b=C[j];bool wafer=(IsInlineWafer(a)||IsInlineWafer(b))&&!IsBlind(a)&&!IsBlind(b);double gg=wafer?Math.Max(g,0.035):g;bool ok=true;for(int k=0;k<3&&ok;k++)if(a.mn[k]-b.mx[k]>gg||b.mn[k]-a.mx[k]>gg)ok=false;if(!ok)continue;V p=null;double bd=1e9;
    // pipe end inside the other box
    foreach(var q in new[]{new{c=a,o=b},new{c=b,o=a}}){var es=new List<V>();if(q.c.pipe){es.Add(q.c.a);es.Add(q.c.b);}else es.AddRange(q.c.ports);foreach(var e in es){double d=0;for(int k=0;k<3;k++){double z=Math.Max(0,Math.Max(q.o.mn[k]-e[k],e[k]-q.o.mx[k]));d+=z*z;}d=Math.Sqrt(d);
       double extra=0;if(q.o.pipe){var pr=Proj(q.o,e);double rr=(pr-e).Len();if(rr>q.o.r+gg)continue;}
       else if(q.o.ports.Count>0){double m=q.o.ports.Min(z=>(z-e).Len());extra=Math.Min(m,.05);}
       if(d<=gg&&d+extra<bd){bd=d+extra;p=e;}}}
    if(p==null&&(a.pipe||b.pipe)){var pi=a.pipe?a:b;var ot=a.pipe?b:a;if(ot.kind.Contains("olet")){var ce=new V((ot.mn[0]+ot.mx[0])/2,(ot.mn[1]+ot.mx[1])/2,(ot.mn[2]+ot.mx[2])/2);var pr=Proj(pi,ce);if((pr-ce).Len()<pi.r+.15)p=pr;}}
    if(p==null&&!(a.pipe&&b.pipe)&&((!a.pipe&&a.ports.Count<2)||(!b.pipe&&b.ports.Count<2)))p=Ring(a,b);
    if(p==null&&wafer){int big=0;var ce=new V(0,0,0);for(int k=0;k<3;k++){double l=Math.Max(a.mn[k],b.mn[k]),h=Math.Min(a.mx[k],b.mx[k]);ce[k]=(l+h)/2;if(h-l>.65*Math.Min(a.od,b.od))big++;}if(big>=2){var fl=IsInlineWafer(a)&&!IsInlineWafer(b)?b:a;if(fl.kind.Contains("lange")){for(int k=0;k<3;k++){double e=fl.mx[k]-fl.mn[k];if(e>.8*fl.od)ce[k]=(fl.mn[k]+fl.mx[k])/2;}}p=ce;}}
    if(p==null)continue;var ed=new Edge{a=a,b=b,p=p,id=E.Count};E.Add(ed);a.con.Add(ed);b.con.Add(ed);}}}
 // Detect or demote S3D elbow/riser/tee dead-end dummy legs (<=maxLen, only attached at one end to larger main pipe/elbow/tee, ignoring <=minNps instrument branch bosses).
 // dryRun=true only populates DummyLegSamples without mutating NET.C; keepPattern skips matching lines/items.
 public static int PruneDummyLegs(double maxLen,double minNps){return PruneDummyLegs(maxLen,minNps,false,null);}
 public static int PruneDummyLegs(double maxLen,double minNps,bool dryRun,string keepPattern){
  DummyLegSamples.Clear();
  Regex keepRx=string.IsNullOrWhiteSpace(keepPattern)?null:new Regex(keepPattern,RegexOptions.IgnoreCase);
  var drop=new HashSet<Comp>();
  foreach(var c in C){
   if(!c.pipe)continue;
   if(c.nps<=minNps+1e-6)continue;
   if(keepRx!=null&&(keepRx.IsMatch(c.line)||keepRx.IsMatch(c.name)))continue;
   double L=(c.b-c.a).Len();
   if(L<=1e-4||L>maxLen+1e-6)continue;
   if(c.con.Count==0)continue;
   bool nearA=false,nearB=false,allLargerHost=true,hasHost=false;
   double endTol=Math.Max(0.15,c.od*1.1);
   foreach(var ed in c.con){
    var nb=(ed.a==c)?ed.b:ed.a;
    if(nb.nps>0&&nb.nps<=minNps+1e-6)continue;
    double da=(ed.p-c.a).Len(),db=(ed.p-c.b).Len();
    if(da>endTol&&db>endTol){allLargerHost=false;break;}
    if(da<=db)nearA=true;else nearB=true;
    if(!IsMainPipeOrElbow(nb)||nb.od<=c.od+0.002){allLargerHost=false;break;}
    hasHost=true;
   }
   if(hasHost&&allLargerHost&&(nearA^nearB)){
    drop.Add(c);
    if(DummyLegSamples.Count<20)DummyLegSamples.Add(c.line+":"+c.name+" (L="+L.ToString("0.00",CultureInfo.InvariantCulture)+"m, "+c.sizeRaw+")");
   }
  }
  if(drop.Count==0||dryRun)return drop.Count;
  var kept=new List<Comp>(C.Count-drop.Count);
  foreach(var c in C){
   if(drop.Contains(c)){S.Add(c);DummyLegItems++;SupportItems++;}
   else{c.id=kept.Count;kept.Add(c);}
  }
  C=kept;
  Link(lastGap);
  return drop.Count;
 }
 public static List<V> In(Comp c,V a,V b){return Inside(c,a,b);}
 static List<V> Inside(Comp c,V a,V b){var o=new List<V>{a};if(c.pipe){o.Add(Proj(c,a));o.Add(Proj(c,b));o.Add(b);return o;}
   int na=Nax(c,a),nb=Nax(c,b);var d=b-a;int big=0;for(int k=0;k<3;k++)if(Math.Abs(d[k])>.012)big++;if(big<=1||c.kind.StartsWith("45")){o.Add(b);return o;}
   if(na!=nb){var q=a.C();q[na]=b[na];// arc a-q-b
      var e=(q-b);if(c.kind.StartsWith("90")){for(int i=1;i<8;i++){double t=i/8.0,w=.7071;double A=(1-t)*(1-t),B=2*t*(1-t)*w,G=t*t,D=A+B+G;o.Add(a*(A/D)+q*(B/D)+b*(G/D));}}else o.Add(q);}
   o.Add(b);return o;}
 static int Nax(Comp c,V p){int r=0;double m=1e9;for(int i=0;i<c.ports.Count;i++){double d=(c.ports[i]-p).Len();if(d<m){m=d;r=c.pax[i];}}if(m<.03)return r;m=1e9;for(int k=0;k<3;k++){double d=Math.Min(Math.Abs(p[k]-c.mn[k]),Math.Abs(p[k]-c.mx[k]));if(d<m){m=d;r=k;}}return r;}
 public static double PL(List<V> p){double s=0;for(int i=1;i<p.Count;i++)s+=(p[i]-p[i-1]).Len();return s;}
 public static string Hit(Rt r,string rx){var o=new List<string>();foreach(var c in C){if(!Regex.IsMatch(c.name,rx))continue;double d=1e9;for(int i=1;i<r.p.Count;i++)for(int s=0;s<=10;s++){var q=r.p[i-1]+(r.p[i]-r.p[i-1])*(s/10.0);double e=0;for(int k=0;k<3;k++){double z=Math.Max(0,Math.Max(c.mn[k]-q[k],q[k]-c.mx[k]));e+=z*z;}d=Math.Min(d,Math.Sqrt(e));}if(d<.02)o.Add(c.line+":"+c.name.Split((char)124)[1]);}return string.Join(" ",o.ToArray());}
 static V PortDir(Comp c,V p,V refPt,bool outward){
  V u=null;
  if(c.pipe){
   V d=c.b-c.a;double L=d.Len();
   if(L>1e-6)u=d*(1.0/L);
  }else{
   int ax=Nax(c,p);
   u=new V(ax==0?1:0,ax==1?1:0,ax==2?1:0);
  }
  if(u==null||refPt==null)return null;
  V rv=outward?(p-refPt):(refPt-p);
  double dp=rv.Dot(u);
  if(Math.Abs(dp)<1e-4)return null;
  return dp<0?(u*-1.0):u;
 }
 static void SetRouteDirs(Rt r,Comp cs,V ps,Comp ct,V pt){
  if(r.p.Count<2)return;
  V refS=null,refE=null;
  for(int i=1;i<r.p.Count;i++)if((r.p[i]-r.p[0]).Len()>0.01){refS=r.p[i];break;}
  for(int i=r.p.Count-2;i>=0;i--)if((r.p[r.p.Count-1]-r.p[i]).Len()>0.01){refE=r.p[i];break;}
  r.dirStart=PortDir(cs,ps,refS,false)??EndDir(r.p,false);
  r.dirEnd=PortDir(ct,pt,refE,true)??EndDir(r.p,true);
 }
 public static Rt Route(string lines,double[] s,double[] t){var al=new HashSet<string>(lines.Split(new[]{' ',',',';'},StringSplitOptions.RemoveEmptyEntries));var vs=new V(s[0],s[1],s[2]);var vt=new V(t[0],t[1],t[2]);var r=new Rt();Comp cs=null,ct=null;V ps=null,pt=null;double ds=1e9,dt=1e9;double scS=1e9,scT=1e9;
   foreach(var c in C){if(!al.Contains(c.line))continue;bool isFl=c.kind.IndexOf("Flange",StringComparison.OrdinalIgnoreCase)>=0||c.kind.IndexOf("Nozzle",StringComparison.OrdinalIgnoreCase)>=0;var es=new List<V>();if(c.pipe){es.Add(c.a);es.Add(c.b);es.Add(Proj(c,vs));es.Add(Proj(c,vt));}else es.AddRange(c.ports);foreach(var e in es){double d=(e-vs).Len();double pen=isFl?-0.005:0;if(d+pen<scS||(Math.Abs(d+pen-scS)<1e-6&&d<ds)){scS=d+pen;ds=d;cs=c;ps=e;}d=(e-vt).Len();if(d+pen<scT||(Math.Abs(d+pen-scT)<1e-6&&d<dt)){scT=d+pen;dt=d;ct=c;pt=e;}}}
   if(cs==null||ct==null){r.err="NO PATH; no components found in lines ["+lines+"]";return r;}
   var dist=new Dictionary<int,double>();var prev=new Dictionary<int,int>();var via=new Dictionary<int,Comp>();var open=new HashSet<int>();var done=new HashSet<int>();
   if(cs==ct){Add(r,Inside(cs,ps,pt),cs);SetRouteDirs(r,cs,ps,ct,pt);r.len=PL(r.p);r.err="ds="+ds.ToString("0.00",CultureInfo.InvariantCulture)+" dt="+dt.ToString("0.00",CultureInfo.InvariantCulture);return r;}
   foreach(var e in cs.con){dist[e.id]=PL(Inside(cs,ps,e.p));prev[e.id]=-1;via[e.id]=cs;open.Add(e.id);}
   int end=-1;double bestEnd=1e9;while(open.Count>0){int u=-1;double m=1e18;foreach(var i in open)if(dist[i]<m){m=dist[i];u=i;}open.Remove(u);done.Add(u);if(m>=bestEnd)break;var e=E[u];foreach(var c in new[]{e.a,e.b}){if(!al.Contains(c.line))continue;if(c==ct){double q=m+PL(Inside(c,e.p,pt));if(q<bestEnd){bestEnd=q;end=u;}continue;}if(c==via[u])continue;foreach(var f in c.con){if(done.Contains(f.id)||f==e)continue;double q=m+PL(Inside(c,e.p,f.p));double old;if(!dist.TryGetValue(f.id,out old)||q<old){dist[f.id]=q;prev[f.id]=u;via[f.id]=c;open.Add(f.id);}}}}
   if(end<0){r.err="NO PATH; reached "+string.Join(",",done.SelectMany(i=>new[]{E[i].a.line,E[i].b.line}).Distinct().ToArray())+" ds="+ds.ToString("0.00",CultureInfo.InvariantCulture)+" dt="+dt.ToString("0.00",CultureInfo.InvariantCulture);double q=1e9;V qq=null;foreach(var i in done){double d=(E[i].p-vt).Len();if(d<q){q=d;qq=E[i].p;}}r.err+=" closest "+qq+" d="+q.ToString("0.00",CultureInfo.InvariantCulture)+" start "+ps+" "+cs.name;return r;}
   var ch=new List<int>();for(int i=end;i>=0;i=prev[i])ch.Add(i);ch.Reverse();V cur=ps;foreach(var i in ch){var seg=Inside(via[i],cur,E[i].p);Add(r,seg,via[i]);cur=E[i].p;}Add(r,Inside(ct,cur,pt),ct);SetRouteDirs(r,cs,ps,ct,pt);r.len=PL(r.p);r.err="ds="+ds.ToString("0.00",CultureInfo.InvariantCulture)+" dt="+dt.ToString("0.00",CultureInfo.InvariantCulture);return r;}
 static V EndDir(List<V> pts,bool atEnd){
  if(pts.Count<2)return null;
  if(atEnd){
   V p1=pts[pts.Count-1];
   for(int i=pts.Count-2;i>=0;i--){V d=p1-pts[i];double L=d.Len();if(L>0.01)return d*(1.0/L);}
  }else{
   V p0=pts[0];
   for(int i=1;i<pts.Count;i++){V d=pts[i]-p0;double L=d.Len();if(L>0.01)return d*(1.0/L);}
  }
  return null;
 }
 static void PushPt(Rt r,V pt,double od){
  if(r.p.Count>0&&(r.p[r.p.Count-1]-pt).Len()<0.004)return;
  r.p.Add(pt);r.od.Add(od);
 }
 // Join route segments while preserving per-vertex true S3D OD and automatically inserting orthogonal valve-center corner across 90-degree angle valves (e.g. PSV)
 public static Rt Join(List<Rt> parts,double[] viaPt,bool autoOrtho){
  var vps=viaPt!=null?new List<double[]>{viaPt}:null;
  return Join(parts,vps,autoOrtho);
 }
 public static Rt Join(List<Rt> parts,List<double[]> viaPts,bool autoOrtho){
  var r=new Rt();var notes=new List<string>();
  for(int pi=0;pi<parts.Count;pi++){
   var nxt=parts[pi];if(nxt==null||nxt.p.Count==0)continue;
   if(r.p.Count>0){
    V p1=r.p[r.p.Count-1],p2=nxt.p[0];
    double od1=r.od.Count>0?r.od[r.od.Count-1]:0.1;
    double od2=nxt.od.Count>0?nxt.od[0]:od1;
    double gap=(p2-p1).Len();
    double[] vp=(viaPts!=null&&pi-1<viaPts.Count)?viaPts[pi-1]:null;
    if(vp!=null&&vp.Length==3){
     var vc=new V(vp[0],vp[1],vp[2]);
     PushPt(r,vc,Math.Min(od1,od2));
     notes.Add("via_corner="+vc.ToString());
    }else if(gap>0.02){
     V u1=r.dirEnd??EndDir(r.p,true),u2=nxt.dirStart??EndDir(nxt.p,false);
     bool spliced=false;
     string failWhy=null;
     if(u1!=null&&u2!=null){
      double dot=u1.Dot(u2);
      V w=p2-p1;
      if(dot>0.95){
       double fwd=w.Dot(u1);
       double perp=(w-u1*fwd).Len();
       if(fwd>0&&perp<=0.02){
        if(gap<15.0){
         spliced=true;
         notes.Add("inline_bridge="+gap.ToString("0.00",CultureInfo.InvariantCulture)+"m");
        }else{
         failWhy="coaxial gap="+gap.ToString("0.00",CultureInfo.InvariantCulture)+"m exceeds 15m inline bridge limit";
        }
       }
      }
      if(!spliced&&autoOrtho&&Math.Abs(dot)<0.25){
       if(gap>=5.0){
        failWhy="orthogonal gap="+gap.ToString("0.00",CultureInfo.InvariantCulture)+"m exceeds 5m auto_ortho limit";
       }else{
        double d=w.Dot(u1),e=w.Dot(u2),den=1.0-dot*dot;
        double s=(d-dot*e)/den,tLine=(dot*d-e)/den;
        if(s>0.005&&tLine<-0.005&&s<gap*1.5&&(-tLine)<gap*1.5){
         V q1=p1+u1*s,q2=p2+u2*tLine;double skew=(q1-q2).Len();
         if(skew<=0.25){
          spliced=true;
          if(skew<=0.02){
           V q=(q1+q2)*0.5;PushPt(r,q,Math.Min(od1,od2));
           notes.Add("ortho_corner="+q.ToString());
          }else{
           PushPt(r,q1,od1);PushPt(r,q2,od2);
           notes.Add("ortho_dogleg="+q1.ToString()+"->"+q2.ToString());
          }
         }
        }
       }
      }
     }
     if(!spliced&&autoOrtho){
      if(failWhy==null)failWhy="non-collinear gap="+gap.ToString("0.00",CultureInfo.InvariantCulture)+"m";
      r.err="JOIN FAILED: "+failWhy+" between segment "+(pi-1)+" and "+pi+" (provide explicit via/vias or fix model gap)";
      return r;
     }
    }
   }
   if(r.dirStart==null)r.dirStart=nxt.dirStart??EndDir(nxt.p,false);
   for(int i=0;i<nxt.p.Count;i++){
    double o=i<nxt.od.Count?nxt.od[i]:(r.od.Count>0?r.od[r.od.Count-1]:0.1);
    PushPt(r,nxt.p[i],o);
   }
   r.dirEnd=nxt.dirEnd??EndDir(nxt.p,true);
   foreach(var ln in nxt.lines)if(r.lines.Count==0||r.lines[r.lines.Count-1]!=ln)r.lines.Add(ln);
  }
  r.len=PL(r.p);r.err=string.Join(" ",notes.ToArray());return r;
 }
 // Per-vertex dynamic flow-core radius = 78% of true S3D pipe radius (0.78 * OD / 2)
 public static List<double> CoreRadii(Rt r,double factor){
  var o=new List<double>(r.p.Count);
  for(int i=0;i<r.p.Count;i++){
   double od=(i<r.od.Count&&r.od[i]>0)?r.od[i]:0.1;
   o.Add(Math.Round(od*0.5*factor,4));
  }
  return o;
 }
 static void Add(Rt r,List<V> s,Comp c){if(r.lines.Count==0||r.lines[r.lines.Count-1]!=c.line)r.lines.Add(c.line);foreach(var p in s){if(r.p.Count>0&&(r.p[r.p.Count-1]-p).Len()<.004)continue;r.p.Add(p);r.od.Add(c.od);}}
 public static List<string> Free(double minNps){var o=new List<string>();foreach(var c in C){if(c.nps<minNps||IsBlind(c))continue;var es=c.pipe?new List<V>{c.a,c.b}:c.ports;foreach(var e in es){if(c.con.Any(z=>(z.p-e).Len()<.02))continue;if(!c.pipe&&!(c.kind.Contains("lange")||c.kind.Contains("Nozzle")||c.kind.Contains("90")||c.kind.Contains("Size")||c.kind.Contains("45")))continue;o.Add(c.line+" "+c.sizeRaw+" "+c.kind+" "+e);}}return o;}
}
