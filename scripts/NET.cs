using System;using System.IO;using System.Text;using System.Linq;using System.Collections.Generic;using System.Globalization;using System.Text.RegularExpressions;
public class V{public double x,y,z;public V(double a,double b,double c){x=a;y=b;z=c;}
 public double this[int i]{get{return i==0?x:i==1?y:z;}set{if(i==0)x=value;else if(i==1)y=value;else z=value;}}
 public static V operator+(V a,V b){return new V(a.x+b.x,a.y+b.y,a.z+b.z);} public static V operator-(V a,V b){return new V(a.x-b.x,a.y-b.y,a.z-b.z);} public static V operator*(V a,double k){return new V(a.x*k,a.y*k,a.z*k);}
 public double Dot(V b){return x*b.x+y*b.y+z*b.z;} public double Len(){return Math.Sqrt(Dot(this));} public V C(){return new V(x,y,z);}
 public override string ToString(){return string.Format(CultureInfo.InvariantCulture,"{0:0.000},{1:0.000},{2:0.000}",x,y,z);}}
public class Comp{public int id;public string line,name,kind,sizeRaw;public double nps,od;public float[] t;public double[] mn=new double[3],mx=new double[3];public bool pipe;public V a,b;public double r;public List<V> ports=new List<V>();public List<int> pax=new List<int>();public List<Edge> con=new List<Edge>();}
public class Edge{public Comp a,b;public V p;public int id;}
public class Rt{public List<V> p=new List<V>();public List<string> lines=new List<string>();public double len;public string err;public List<double> od=new List<double>();}
public static class NET{
 public static List<Comp> C=new List<Comp>();public static List<Comp> S=new List<Comp>();public static List<Edge> E=new List<Edge>();
 public static int TotalItems=0,RecognizedItems=0,SupportItems=0,UnrecognizedItems=0;
 public static List<string> UnrecognizedSamples=new List<string>();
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
 // Recognizes imperial (2"-, 1-1/2"-, 2IN-) and metric (DN50-, DN 150-, 50MM-). Never passes DN to OdFromNps!
 public static bool ParseSize(string s,out double nps,out double odM,out string raw){
  nps=0;odM=0;raw="";
  if(string.IsNullOrEmpty(s))return false;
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
  double r=0;
  if(vStr.Contains("/")){
   var w=Regex.Match(vStr,@"^(?:(\d+)[ \-])?(\d+)/(\d+)$");
   if(!w.Success)return false;
   double z=w.Groups[1].Success?double.Parse(w.Groups[1].Value,CultureInfo.InvariantCulture):0;
   r=z+double.Parse(w.Groups[2].Value,CultureInfo.InvariantCulture)/double.Parse(w.Groups[3].Value,CultureInfo.InvariantCulture);
  }else if(!double.TryParse(vStr,NumberStyles.Any,CultureInfo.InvariantCulture,out r)){return false;}
  odM=OdFromNps(r);
  if(odM<=0)return false;
  nps=r;raw=vStr+"\"";return true;
 }
 static bool IsSupport(string name,string kind){
  return Regex.IsMatch(name+"|"+kind,@"(?i)\b(Support|Hanger|Shoe|Guide|Clamp|U-?Bolt|Spring|Trunnion|Anchor|PipeSupport|SUP)\b");
 }
 public static void Load(string f,string ln){using(var r=new BinaryReader(new FileStream(f,FileMode.Open,FileAccess.Read,FileShare.ReadWrite),Encoding.UTF8)){while(r.BaseStream.Position<r.BaseStream.Length){var c=new Comp();c.name=r.ReadString();int n=r.ReadInt32();var b=r.ReadBytes(n*4);c.t=new float[n];Buffer.BlockCopy(b,0,c.t,0,n*4);if(n==0||c.name.Contains("Operation Volume"))continue;c.line=ln;TotalItems++;
   for(int k=0;k<3;k++){c.mn[k]=1e9;c.mx[k]=-1e9;}for(int i=0;i<n;i++){int k=i%3;c.mn[k]=Math.Min(c.mn[k],c.t[i]);c.mx[k]=Math.Max(c.mx[k],c.t[i]);}
   var p=c.name.Split('|');c.kind=p.Length>1?Regex.Replace(p[1],@"-\d+$",""):"";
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
   if(ax>=0){var m=new V((c.mn[0]+c.mx[0])/2,(c.mn[1]+c.mx[1])/2,(c.mn[2]+c.mx[2])/2);c.a=m.C();c.b=m.C();c.a[ax]=c.mn[ax];c.b[ax]=c.mx[ax];c.r=(e[(ax+1)%3]+e[(ax+2)%3])/4;return;}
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
 public static void Link(double g){E.Clear();foreach(var c in C)c.con.Clear();for(int i=0;i<C.Count;i++){var a=C[i];for(int j=i+1;j<C.Count;j++){var b=C[j];bool ok=true;for(int k=0;k<3&&ok;k++)if(a.mn[k]-b.mx[k]>g||b.mn[k]-a.mx[k]>g)ok=false;if(!ok)continue;V p=null;double bd=1e9;
    // pipe end inside the other box
    foreach(var q in new[]{new{c=a,o=b},new{c=b,o=a}}){var es=new List<V>();if(q.c.pipe){es.Add(q.c.a);es.Add(q.c.b);}else es.AddRange(q.c.ports);foreach(var e in es){double d=0;for(int k=0;k<3;k++){double z=Math.Max(0,Math.Max(q.o.mn[k]-e[k],e[k]-q.o.mx[k]));d+=z*z;}d=Math.Sqrt(d);
       double extra=0;if(q.o.pipe){var pr=Proj(q.o,e);double rr=(pr-e).Len();if(rr>q.o.r+g)continue;}
       else if(q.o.ports.Count>0){double m=q.o.ports.Min(z=>(z-e).Len());extra=Math.Min(m,.05);}
       if(d<=g&&d+extra<bd){bd=d+extra;p=e;}}}
    if(p==null&&(a.pipe||b.pipe)){var pi=a.pipe?a:b;var ot=a.pipe?b:a;if(ot.kind.Contains("olet")){var ce=new V((ot.mn[0]+ot.mx[0])/2,(ot.mn[1]+ot.mx[1])/2,(ot.mn[2]+ot.mx[2])/2);var pr=Proj(pi,ce);if((pr-ce).Len()<pi.r+.15)p=pr;}}if(p==null&&!(a.pipe&&b.pipe)&&((!a.pipe&&a.ports.Count<2)||(!b.pipe&&b.ports.Count<2)))p=Ring(a,b);if(p==null&&(a.kind.Contains("Spacer")||b.kind.Contains("Spacer")||a.kind.Contains("Spectacle")||b.kind.Contains("Spectacle"))){int big=0;var ce=new V(0,0,0);for(int k=0;k<3;k++){double l=Math.Max(a.mn[k],b.mn[k]),h=Math.Min(a.mx[k],b.mx[k]);ce[k]=(l+h)/2;if(h-l>.7*Math.Min(a.od,b.od))big++;}if(big>=2){var fl=a.kind.Contains("S")&&(a.kind.Contains("Spacer")||a.kind.Contains("Spectacle"))?b:a;if(fl.kind.Contains("lange")){for(int k=0;k<3;k++){double e=fl.mx[k]-fl.mn[k];if(e>.8*fl.od)ce[k]=(fl.mn[k]+fl.mx[k])/2;}}p=ce;}}if(p==null)continue;var ed=new Edge{a=a,b=b,p=p,id=E.Count};E.Add(ed);a.con.Add(ed);b.con.Add(ed);}}}
 public static List<V> In(Comp c,V a,V b){return Inside(c,a,b);}
 static List<V> Inside(Comp c,V a,V b){var o=new List<V>{a};if(c.pipe){o.Add(Proj(c,a));o.Add(Proj(c,b));o.Add(b);return o;}
   int na=Nax(c,a),nb=Nax(c,b);var d=b-a;int big=0;for(int k=0;k<3;k++)if(Math.Abs(d[k])>.012)big++;if(big<=1||c.kind.StartsWith("45")){o.Add(b);return o;}
   if(na!=nb){var q=a.C();q[na]=b[na];// arc a-q-b
      var e=(q-b);int oth=3-na-nb;double R1=(q-a).Len(),R2=e.Len();if(c.kind.StartsWith("90")){for(int i=1;i<8;i++){double t=i/8.0,w=.7071;double A=(1-t)*(1-t),B=2*t*(1-t)*w,G=t*t,D=A+B+G;o.Add(a*(A/D)+q*(B/D)+b*(G/D));}}else o.Add(q);}
   o.Add(b);return o;}
 static int Nax(Comp c,V p){int r=0;double m=1e9;for(int i=0;i<c.ports.Count;i++){double d=(c.ports[i]-p).Len();if(d<m){m=d;r=c.pax[i];}}if(m<.03)return r;m=1e9;for(int k=0;k<3;k++){double d=Math.Min(Math.Abs(p[k]-c.mn[k]),Math.Abs(p[k]-c.mx[k]));if(d<m){m=d;r=k;}}return r;}
 public static double PL(List<V> p){double s=0;for(int i=1;i<p.Count;i++)s+=(p[i]-p[i-1]).Len();return s;}
 // route from the open end of a component nearest to s to the one nearest to t, only through the named lines
 public static string Hit(Rt r,string rx){var o=new List<string>();foreach(var c in C){if(!Regex.IsMatch(c.name,rx))continue;double d=1e9;for(int i=1;i<r.p.Count;i++)for(int s=0;s<=10;s++){var q=r.p[i-1]+(r.p[i]-r.p[i-1])*(s/10.0);double e=0;for(int k=0;k<3;k++){double z=Math.Max(0,Math.Max(c.mn[k]-q[k],q[k]-c.mx[k]));e+=z*z;}d=Math.Min(d,Math.Sqrt(e));}if(d<.02)o.Add(c.line+":"+c.name.Split((char)124)[1]);}return string.Join(" ",o.ToArray());}
 public static Rt Route(string lines,double[] s,double[] t){var al=new HashSet<string>(lines.Split(' '));var vs=new V(s[0],s[1],s[2]);var vt=new V(t[0],t[1],t[2]);var r=new Rt();Comp cs=null,ct=null;V ps=null,pt=null;double ds=1e9,dt=1e9;
   foreach(var c in C){if(!al.Contains(c.line))continue;var es=new List<V>();if(c.pipe){es.Add(c.a);es.Add(c.b);es.Add(Proj(c,vs));es.Add(Proj(c,vt));}else es.AddRange(c.ports);foreach(var e in es){double d=(e-vs).Len();if(d<ds){ds=d;cs=c;ps=e;}d=(e-vt).Len();if(d<dt){dt=d;ct=c;pt=e;}}}
   if(cs==null||ct==null){r.err="NO PATH; no components found in lines ["+lines+"]";return r;}
   var dist=new Dictionary<int,double>();var prev=new Dictionary<int,int>();var via=new Dictionary<int,Comp>();var open=new HashSet<int>();var done=new HashSet<int>();
   if(cs==ct){r.p=Inside(cs,ps,pt);r.len=PL(r.p);r.lines.Add(cs.line);r.err="ds="+ds.ToString("0.00",CultureInfo.InvariantCulture)+" dt="+dt.ToString("0.00",CultureInfo.InvariantCulture);return r;}
   foreach(var e in cs.con){dist[e.id]=PL(Inside(cs,ps,e.p));prev[e.id]=-1;via[e.id]=cs;open.Add(e.id);}
   int end=-1;double bestEnd=1e9;while(open.Count>0){int u=-1;double m=1e18;foreach(var i in open)if(dist[i]<m){m=dist[i];u=i;}open.Remove(u);done.Add(u);if(m>=bestEnd)break;var e=E[u];foreach(var c in new[]{e.a,e.b}){if(!al.Contains(c.line))continue;if(c==ct){double q=m+PL(Inside(c,e.p,pt));if(q<bestEnd){bestEnd=q;end=u;}continue;}if(c==via[u])continue;foreach(var f in c.con){if(done.Contains(f.id)||f==e)continue;double q=m+PL(Inside(c,e.p,f.p));double old;if(!dist.TryGetValue(f.id,out old)||q<old){dist[f.id]=q;prev[f.id]=u;via[f.id]=c;open.Add(f.id);}}}}
   if(end<0){r.err="NO PATH; reached "+string.Join(",",done.SelectMany(i=>new[]{E[i].a.line,E[i].b.line}).Distinct().ToArray())+" ds="+ds.ToString("0.00",CultureInfo.InvariantCulture)+" dt="+dt.ToString("0.00",CultureInfo.InvariantCulture);double q=1e9;V qq=null;foreach(var i in done){double d=(E[i].p-vt).Len();if(d<q){q=d;qq=E[i].p;}}r.err+=" closest "+qq+" d="+q.ToString("0.00",CultureInfo.InvariantCulture)+" start "+ps+" "+cs.name;return r;}
   var ch=new List<int>();for(int i=end;i>=0;i=prev[i])ch.Add(i);ch.Reverse();V cur=ps;foreach(var i in ch){var seg=Inside(via[i],cur,E[i].p);Add(r,seg,via[i]);cur=E[i].p;}Add(r,Inside(ct,cur,pt),ct);r.len=PL(r.p);r.err="ds="+ds.ToString("0.00",CultureInfo.InvariantCulture)+" dt="+dt.ToString("0.00",CultureInfo.InvariantCulture);return r;}
 static void Add(Rt r,List<V> s,Comp c){if(r.lines.Count==0||r.lines[r.lines.Count-1]!=c.line)r.lines.Add(c.line);foreach(var p in s){if(r.p.Count>0&&(r.p[r.p.Count-1]-p).Len()<.004)continue;r.p.Add(p);r.od.Add(c.od);}}
 public static List<string> Free(double minNps){var o=new List<string>();foreach(var c in C){if(c.nps<minNps||c.kind=="Blind Flange"||c.kind=="Plug")continue;var es=c.pipe?new List<V>{c.a,c.b}:c.ports;foreach(var e in es){if(c.con.Any(z=>(z.p-e).Len()<.02||(c.pipe==false&&z.p!=null&&(z.p-e).Len()<.02)))continue;if(!c.pipe&&!(c.kind.Contains("lange")||c.kind.Contains("90")||c.kind.Contains("Size")||c.kind.Contains("45")))continue;o.Add(c.line+" "+c.sizeRaw+" "+c.kind+" "+e);}}return o;}
}
