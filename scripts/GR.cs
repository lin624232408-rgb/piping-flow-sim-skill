using System;using System.IO;using System.Collections.Generic;using System.Text;using System.Globalization;
public class GI{public string path;public float[] t;public float[] mn=new float[3],mx=new float[3];
 public bool sloped;public double[] a,b;public double rad;
 public string S(){return string.Format(CultureInfo.InvariantCulture,"{0} t{1} [{2:0.00},{3:0.00},{4:0.00}]~[{5:0.00},{6:0.00},{7:0.00}]",path.Replace("|Geometry",""),t.Length/9,mn[0],mn[1],mn[2],mx[0],mx[1],mx[2]);}}
public static class GR{
 public static List<GI> Read(string f){var l=new List<GI>();using(var r=new BinaryReader(new FileStream(f,FileMode.Open,FileAccess.Read,FileShare.ReadWrite),Encoding.UTF8)){while(r.BaseStream.Position<r.BaseStream.Length){var g=new GI();g.path=r.ReadString();int n=r.ReadInt32();var b=r.ReadBytes(n*4);g.t=new float[n];Buffer.BlockCopy(b,0,g.t,0,n*4);for(int k=0;k<3;k++){g.mn[k]=1e9f;g.mx[k]=-1e9f;}for(int i=0;i<n;i++){int k=i%3;if(g.t[i]<g.mn[k])g.mn[k]=g.t[i];if(g.t[i]>g.mx[k])g.mx[k]=g.t[i];}FitSloped(g);l.Add(g);}}return l;}
 // Fit centreline segment A-B and radius for straight pipes (including shallow slopes) so AABB slack cannot mask ISO offsets
 static void FitSloped(GI g){
  if(g.t.Length<9||g.path.IndexOf("|Pipe",StringComparison.OrdinalIgnoreCase)<0)return;
  double[] e={g.mx[0]-g.mn[0],g.mx[1]-g.mn[1],g.mx[2]-g.mn[2]};
  int nv=g.t.Length/3;double ox=0,oy=0,oz=0;for(int i=0;i<nv;i++){ox+=g.t[i*3];oy+=g.t[i*3+1];oz+=g.t[i*3+2];}ox/=nv;oy/=nv;oz/=nv;
  double[,] M=new double[3,3];
  for(int i=0;i<nv;i++){double[] d={g.t[i*3]-ox,g.t[i*3+1]-oy,g.t[i*3+2]-oz};for(int a=0;a<3;a++)for(int b=0;b<3;b++)M[a,b]+=d[a]*d[b];}
  double[] x={e[0]+.01,e[1]+.013,e[2]+.017};if(M[0,1]<0&&Math.Abs(M[0,1])>1e-6)x[1]=-x[1];if(M[0,2]<0&&Math.Abs(M[0,2])>1e-6)x[2]=-x[2];
  for(int it=0;it<120;it++){double[] y={M[0,0]*x[0]+M[0,1]*x[1]+M[0,2]*x[2],M[1,0]*x[0]+M[1,1]*x[1]+M[1,2]*x[2],M[2,0]*x[0]+M[2,1]*x[1]+M[2,2]*x[2]};double L=Math.Sqrt(y[0]*y[0]+y[1]*y[1]+y[2]*y[2]);if(L<1e-12)return;x[0]=y[0]/L;x[1]=y[1]/L;x[2]=y[2]/L;}
  double lo=1e9,hi=-1e9,rmax=0;
  for(int i=0;i<nv;i++){double dx=g.t[i*3]-ox,dy=g.t[i*3+1]-oy,dz=g.t[i*3+2]-oz;double s=dx*x[0]+dy*x[1]+dz*x[2];if(s<lo)lo=s;if(s>hi)hi=s;double rx=dx-s*x[0],ry=dy-s*x[1],rz=dz-s*x[2];double rr=Math.Sqrt(rx*rx+ry*ry+rz*rz);if(rr>rmax)rmax=rr;}
  if(hi-lo<rmax*2.5)return;
  g.sloped=true;g.rad=rmax;g.a=new[]{ox+x[0]*lo,oy+x[1]*lo,oz+x[2]*lo};g.b=new[]{ox+x[0]*hi,oy+x[1]*hi,oz+x[2]*hi};}
 public static double MinDist(List<GI> geo,double px,double py,double pz){
  double best=1e18;
  foreach(var g in geo){
   double d;
   if(g.sloped){
    double abx=g.b[0]-g.a[0],aby=g.b[1]-g.a[1],abz=g.b[2]-g.a[2],l2=abx*abx+aby*aby+abz*abz;
    double u=l2>1e-12?Math.Max(0,Math.Min(1,((px-g.a[0])*abx+(py-g.a[1])*aby+(pz-g.a[2])*abz)/l2)):0;
    double dx=px-(g.a[0]+u*abx),dy=py-(g.a[1]+u*aby),dz=pz-(g.a[2]+u*abz);
    d=Math.Max(0,Math.Sqrt(dx*dx+dy*dy+dz*dz)-g.rad);
   }else{
    double dx=px<g.mn[0]?g.mn[0]-px:(px>g.mx[0]?px-g.mx[0]:0);
    double dy=py<g.mn[1]?g.mn[1]-py:(py>g.mx[1]?py-g.mx[1]:0);
    double dz=pz<g.mn[2]?g.mn[2]-pz:(pz>g.mx[2]?pz-g.mx[2]:0);
    d=Math.Sqrt(dx*dx+dy*dy+dz*dz);}
   if(d<best)best=d;}
  return best;}}