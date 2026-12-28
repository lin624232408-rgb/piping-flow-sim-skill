// Read-only Navisworks add-in: find items, list the tree, dump triangles. Run it through nw_run.ps1.
using System; using System.IO; using System.Linq; using System.Text; using System.Text.RegularExpressions; using System.Globalization; using System.Collections.Generic;
using Autodesk.Navisworks.Api; using Autodesk.Navisworks.Api.Plugins; using Autodesk.Navisworks.Api.ComApi; using CA=Autodesk.Navisworks.Api.Interop.ComApi;

public class SimCB : CA.InwSimplePrimitivesCB {
  public double[] M=new double[16]; public double[] O; public List<float> T=new List<float>(); float[] q=new float[9];
  void X(CA.InwSimpleVertex v,float[] o,int k){ Array a=(Array)(object)v.coord; double x=Convert.ToDouble(a.GetValue(1)),y=Convert.ToDouble(a.GetValue(2)),z=Convert.ToDouble(a.GetValue(3)); double w=M[3]*x+M[7]*y+M[11]*z+M[15];
    // subtract the origin in double before the cast: plant coordinates are too large for float
    o[k]=(float)((M[0]*x+M[4]*y+M[8]*z+M[12])/w-O[0]); o[k+1]=(float)((M[1]*x+M[5]*y+M[9]*z+M[13])/w-O[1]); o[k+2]=(float)((M[2]*x+M[6]*y+M[10]*z+M[14])/w-O[2]); }
  public void Triangle(CA.InwSimpleVertex a,CA.InwSimpleVertex b,CA.InwSimpleVertex c){ X(a,q,0);X(b,q,3);X(c,q,6); for(int k=0;k<9;k++) T.Add(q[k]); }
  public void Line(CA.InwSimpleVertex a,CA.InwSimpleVertex b){} public void Point(CA.InwSimpleVertex a){} public void SnapPoint(CA.InwSimpleVertex a){} }

[Plugin("NwSim","PFSIM",DisplayName="NwSim")]
public class NwSim : AddInPlugin {
  static readonly string[] SEP={"||"};
  static string B(ModelItem i){ var b=i.BoundingBox(); return b==null?"nobox":string.Format(CultureInfo.InvariantCulture,"{0:0.###},{1:0.###},{2:0.###} ~ {3:0.###},{4:0.###},{5:0.###}",b.Min.X,b.Min.Y,b.Min.Z,b.Max.X,b.Max.Y,b.Max.Z); }
  static string K(object o){ return string.Join(",",((Array)o).Cast<object>().Select(z=>z.ToString()).ToArray()); }
  static string N(ModelItem i){ return i.DisplayName??""; }
  // every item reached by walking down the name prefixes from the root
  static List<ModelItem> Down(string path){ var l=Application.ActiveDocument.Models.RootItems.ToList(); foreach(var nm in path.Split(SEP,StringSplitOptions.RemoveEmptyEntries)) l=l.SelectMany(r=>r.Children.Where(c=>N(c).StartsWith(nm))).ToList(); return l; }
  static void Tree(StreamWriter w,ModelItem i,int d,int max){ w.WriteLine(new string(' ',d*2)+N(i)+" ["+i.ClassDisplayName+"] ch="+i.Children.Count()+" "+B(i)); if(d<max) foreach(var c in i.Children) Tree(w,c,d+1,max); }
  static int Dump(ModelItem root,string file,double[] org,double limit,StreamWriter log){ var t=DateTime.Now; long tot=0; int n=0,bad=0; bool cut=false;
    using(var w=new BinaryWriter(File.Create(file+".tmp"),Encoding.UTF8)){
      foreach(var i in root.DescendantsAndSelf.Where(z=>z.HasGeometry&&!z.IsHidden)){ if((DateTime.Now-t).TotalSeconds>limit){ cut=true; break; }
        var cb=new SimCB{O=org}; try{ var p=(CA.InwOaPath3)ComApiBridge.ToInwOaPath(i); string pk=K(p.ArrayData);
          // an instanced item returns the fragments of every copy: keep only the ones on this path
          foreach(CA.InwOaFragment3 f in p.Fragments()){ if(K(f.path.ArrayData)!=pk) continue; var m=(Array)(object)((CA.InwLTransform3f3)(object)f.GetLocalToWorldMatrix()).Matrix; for(int q=0;q<16;q++) cb.M[q]=Convert.ToDouble(m.GetValue(q+1)); f.GenerateSimplePrimitives(CA.nwEVertexProperty.eNORMAL,cb); } }
        catch(Exception e){ bad++; log.WriteLine("item err "+N(i)+" "+e.Message); continue; }
        if(cb.T.Count==0) continue; n++; string path=string.Join("|",i.AncestorsAndSelf.TakeWhile(z=>!z.Equals(root)).Select(z=>N(z)).Reverse().ToArray()); w.Write(path); w.Write(cb.T.Count); foreach(var v in cb.T) w.Write(v); tot+=cb.T.Count/9; } }
    File.Delete(file); File.Move(file+".tmp",file); log.WriteLine((cut?"LIMIT ":"")+Path.GetFileName(file)+" items "+n+" tris "+tot+" errors "+bad+" sec "+(DateTime.Now-t).TotalSeconds.ToString("0.0")); log.Flush();
    return (cut||bad>0)?3:0; }
  // return codes: 0 ok, 1 error / wrong units, 2 no match (NONE), 3 incomplete (LIMIT or item errors)
  public override int Execute(params string[] a){ int rc=0; using(var w=new StreamWriter(a[1],a[0]=="dump",Encoding.UTF8)){ try{ var d=Application.ActiveDocument;
    if(a[0]=="find"){ w.WriteLine("file "+d.FileName+" units "+d.Units);
      foreach(var tok in a[2].Split(SEP,StringSplitOptions.RemoveEmptyEntries)){ var s=new Search(); s.Selection.SelectAll(); s.PruneBelowMatch=true; s.Locations=SearchLocations.DescendantsAndSelf;
        s.SearchConditions.Add(SearchCondition.HasPropertyByName(PropertyCategoryNames.Item,DataPropertyNames.ItemName).DisplayStringContains(tok));
        var c=s.FindAll(d,false); w.WriteLine("=== "+tok+" hits "+c.Count); foreach(var i in c.Take(60)) w.WriteLine(string.Join(" > ",i.AncestorsAndSelf.Reverse().Select(z=>N(z)).ToArray())+" | "+B(i)); } }
    else if(a[0]=="tree"){ w.WriteLine("units "+d.Units); foreach(var i in Down(a[2])) Tree(w,i,0,int.Parse(a[3])); }
    else if(a[0]=="dump"){ // log, outdir, origin, path, child regex, fixed name or "", prefix, seconds per item
      if(d.Units!=Units.Meters){ w.WriteLine("ERR unsupported model units: "+d.Units+" (expected Meters)"); return 1; }
      var org=a[3].Split(',').Select(z=>double.Parse(z,CultureInfo.InvariantCulture)).ToArray(); var rx=new Regex(a[5]); int n=0; var used=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      foreach(var r in Down(a[4])) foreach(var c in r.Children.Where(z=>rx.IsMatch(N(z)))){ string nm=a[7]+(a[6]!=""?a[6]:Regex.Replace(N(c),@"[\\/:*?""<>|]","_")),u=nm; for(int k=2;!used.Add(u);k++) u=nm+"~"+k; n++; int dr=Dump(c,Path.Combine(a[2],u+".bin"),org,double.Parse(a[8],CultureInfo.InvariantCulture),w); if(dr!=0&&rc==0) rc=dr; }
      if(n==0){ w.WriteLine("NONE path ["+a[4]+"] match ["+a[5]+"]"); rc=2; } }
  }catch(Exception e){ w.WriteLine("ERR "+e); rc=1; } } return rc; } }
