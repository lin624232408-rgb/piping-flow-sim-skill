using System;using System.IO;using System.IO.Compression;using System.Text;using System.Linq;using System.Collections.Generic;using System.Globalization;
public class MG{public string name;public List<float> vf=new List<float>();public List<ushort> t=new List<ushort>();public int nv{get{return vf.Count/3;}}}
public static class BLD{
 public static List<MG> M=new List<MG>();static Dictionary<string,MG> cur=new Dictionary<string,MG>();
 public static double Scale=0.001,MaxCoord=120.0,MaxEdge=40.0,MaxAbs=0,MaxSpan=0;
 public static int Clip=0,FlyerTris=0,FlyerItems=0;
 public static void Reset(){M.Clear();cur.Clear();Scale=0.001;MaxCoord=120.0;MaxEdge=40.0;MaxAbs=0;MaxSpan=0;Clip=0;FlyerTris=0;FlyerItems=0;}
 static bool BadF(float x){return float.IsNaN(x)||float.IsInfinity(x);}
 public static int Add(string g,float[] t,double cell){var id=new Dictionary<long,int>();var sx=new List<double>();var sy=new List<double>();var sz=new List<double>();var n=new List<int>();var tri=new List<int>();int nt=t.Length/9;var seen=new HashSet<long>();double mc=MaxCoord,me2=MaxEdge>0?MaxEdge*MaxEdge:0;
   for(int i=0;i<nt;i++){
     bool bad=false;
     for(int j=0;j<9;j++){float v=t[i*9+j];if(BadF(v)||(mc>0&&Math.Abs(v)>mc)){bad=true;break;}}
     if(!bad&&me2>0){
       for(int e=0;e<3;e++){int a0=i*9+e*3,b0=i*9+((e+1)%3)*3;double dx=t[b0]-t[a0],dy=t[b0+1]-t[a0+1],dz=t[b0+2]-t[a0+2];if(dx*dx+dy*dy+dz*dz>me2){bad=true;break;}}
     }
     if(bad){FlyerTris++;continue;}
     int[] k=new int[3];
     for(int j=0;j<3;j++){double x=t[i*9+j*3],y=t[i*9+j*3+1],z=t[i*9+j*3+2];long a=(long)Math.Floor((x+1000.0)/cell),b=(long)Math.Floor((y+1000.0)/cell),c=(long)Math.Floor((z+1000.0)/cell);long key=a*4398046511104L+b*2097152L+c;int q;if(!id.TryGetValue(key,out q)){q=sx.Count;id[key]=q;sx.Add(0);sy.Add(0);sz.Add(0);n.Add(0);}sx[q]+=x;sy[q]+=y;sz[q]+=z;n[q]++;k[j]=q;}
     if(k[0]==k[1]||k[1]==k[2]||k[0]==k[2])continue;var s=k.OrderBy(z=>z).ToArray();long h=(long)s[0]*4398046511104L+(long)s[1]*2097152L+(long)s[2];if(!seen.Add(h))continue;tri.Add(k[0]);tri.Add(k[1]);tri.Add(k[2]);}
   if(tri.Count==0)return 0;MG m;if(!cur.TryGetValue(g,out m)){m=new MG{name=g};cur[g]=m;M.Add(m);}
   var map=new int[sx.Count];for(int i=0;i<map.Length;i++)map[i]=-1;
   for(int i=0;i<tri.Count;i+=3){if(m.nv>65500){m=new MG{name=g};cur[g]=m;M.Add(m);for(int j=0;j<map.Length;j++)map[j]=-1;}
     for(int j=0;j<3;j++){int q=tri[i+j];if(map[q]<0){map[q]=m.nv;m.vf.Add((float)(sx[q]/n[q]));m.vf.Add((float)(sy[q]/n[q]));m.vf.Add((float)(sz[q]/n[q]));}m.t.Add((ushort)map[q]);}}
   return tri.Count/3;}
 static short S(double x){double lim=32767.0*Scale;if(Math.Abs(x)>lim)Clip++;return (short)Math.Max(-32767,Math.Min(32767,Math.Round(x/Scale)));}
 public static string File(string f,Func<string,string> grp,double cell,double min){int n=0,k=0,tot=0;double mc=MaxCoord;using(var r=new BinaryReader(new FileStream(f,FileMode.Open,FileAccess.Read,FileShare.ReadWrite),Encoding.UTF8)){while(r.BaseStream.Position<r.BaseStream.Length){var p=r.ReadString();int c=r.ReadInt32();var b=r.ReadBytes(c*4);n++;var t=new float[c];Buffer.BlockCopy(b,0,t,0,c*4);double d=0;bool allOut=false;for(int a=0;a<3;a++){float lo=1e9f,hi=-1e9f;for(int i=a;i<c;i+=3){if(BadF(t[i]))continue;if(t[i]<lo)lo=t[i];if(t[i]>hi)hi=t[i];}if(lo>hi){allOut=true;break;}if(mc>0&&(lo>mc||hi<-mc)){allOut=true;break;}d=Math.Max(d,hi-lo);}if(allOut){FlyerItems++;continue;}if(d<min)continue;var g=grp(p);if(string.IsNullOrEmpty(g))continue;k++;tot+=Add(g,t,cell);}}return Path.GetFileName(f)+" items "+k+"/"+n+" tris "+tot;}
 public static string Lines(){int a=0,b=0;foreach(var c in NET.C){if(c.pipe)continue;if(c.kind.StartsWith("90")&&c.ports.Count==2)continue;a+=Add("L:"+c.line,c.t,Math.Max(.0045,Math.Min(.016,c.nps*.0018+.002)));}foreach(var c in NET.S)b+=Add("SUP",c.t,.012);return "fit "+a+" sup "+b;}
 static string F(double d){return Math.Round(d,3).ToString(CultureInfo.InvariantCulture);}
 static string F4(double d){return Math.Round(d,4).ToString(CultureInfo.InvariantCulture);}
 public static string Tubes(){var s=new StringBuilder("[");bool f=true;foreach(var c in NET.C){List<V> p=null;if(c.pipe)p=new List<V>{c.a,c.b};else if(c.kind.StartsWith("90")&&c.ports.Count==2){p=NET.In(c,c.ports[0],c.ports[1]);}if(p==null)continue;if(!f)s.Append(",");f=false;s.Append("[\""+c.line+"\","+F(c.pipe?c.r:c.od/2)+",["+string.Join(",",p.SelectMany(z=>new[]{F(z.x),F(z.y),F(z.z)}).ToArray())+"]]");}return s.Append("]").ToString();}
 public static string Fittings(){var s=new StringBuilder("[");bool f=true;foreach(var c in NET.C){if(c.pipe)continue;if(c.kind.StartsWith("90")&&c.ports.Count==2)continue;if(!f)s.Append(",");f=false;s.Append("["+F(c.mn[0])+","+F(c.mn[1])+","+F(c.mn[2])+","+F(c.mx[0])+","+F(c.mx[1])+","+F(c.mx[2])+"]");}return s.Append("]").ToString();}
 public static string Poly(List<V> p){return "["+string.Join(",",p.SelectMany(z=>new[]{F(z.x),F(z.y),F(z.z)}).ToArray())+"]";}
 public static string Floats(List<double> a){return "["+string.Join(",",a.Select(z=>F4(z)).ToArray())+"]";}
 public static string Bin(string o){return Bin(o,0);}
 public static string Bin(string o,double requestedScale){
   Clip=0;MaxAbs=0;MaxSpan=0;
   double[] mn={1e18,1e18,1e18},mx={-1e18,-1e18,-1e18};
   foreach(var m in M){for(int i=0;i<m.vf.Count;i++){double v=m.vf[i];int k=i%3;if(v<mn[k])mn[k]=v;if(v>mx[k])mx[k]=v;if(Math.Abs(v)>MaxAbs)MaxAbs=Math.Abs(v);}}
   if(mn[0]<1e17){for(int k=0;k<3;k++)MaxSpan=Math.Max(MaxSpan,mx[k]-mn[k]);}
   if(requestedScale>0)Scale=requestedScale;
   else if(MaxSpan>65.0)Scale=0.002;
   else Scale=0.001;
   var ms=new MemoryStream();var w=new BinaryWriter(ms);var j=new StringBuilder("[");
   foreach(var m in M){if(j.Length>1)j.Append(",");j.Append("[\""+m.name+"\","+m.nv+","+m.t.Count+"]");foreach(var x in m.vf)w.Write(S(x));if(m.vf.Count%2==1)w.Write((short)0);foreach(var x in m.t)w.Write(x);if(m.t.Count%2==1)w.Write((ushort)0);}
   w.Flush();var raw=ms.ToArray();var z=new MemoryStream();using(var g=new GZipStream(z,CompressionLevel.Optimal,true))g.Write(raw,0,raw.Length);System.IO.File.WriteAllText(o,Convert.ToBase64String(z.ToArray()));return j.Append("]").ToString()+"\n"+raw.Length+" gz "+z.Length;}
}
