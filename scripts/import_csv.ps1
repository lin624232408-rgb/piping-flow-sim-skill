# Direct CSV-to-3D importer (no Navisworks / .bin required).
# Reads lines.csv (and optional equip.csv), validates units against job.json,
# splits polylines into 2-point straight segments, builds Int16 equipment meshes (rejecting > +/-32.7 m),
# and writes work\out3d\{tubes.json, routes.json, groups.json, geo.b64} and work\linetab.txt.
param([Parameter(Mandatory)][string]$Job)
. "$PSScriptRoot\common.ps1"
$J=Read-Job $Job
$W=$J.work
$o="$W\out3d"
[void](New-Item -ItemType Directory -Force $o)
$inv=[Globalization.CultureInfo]::InvariantCulture

$jobUnit=if($J.length_unit){$J.length_unit.Trim().ToLowerInvariant()}else{'m'}
if($jobUnit -notin @('m','mm')){throw "job.json: unsupported length_unit '$jobUnit' (supported: m, mm)"}
$scale=if($jobUnit -eq 'mm'){0.001}else{1.0}
$org=@([double]$J.origin[0],[double]$J.origin[1],[double]$J.origin[2])

$jobDir=Split-Path (Resolve-Path -LiteralPath $Job).Path
$linesPath=if($J.csv_lines){$J.csv_lines}else{Join-Path $jobDir 'lines.csv'}
$equipPath=if($J.csv_equip){$J.csv_equip}else{Join-Path $jobDir 'equip.csv'}
if(!(Test-Path -LiteralPath $linesPath)){throw "lines.csv not found: $linesPath"}

function Fmt([double]$x){[math]::Round($x,3).ToString($inv)}
function Parse-Num([string]$s,[string]$ctx){
 $v=0.0
 if(![double]::TryParse($s.Trim(),[Globalization.NumberStyles]::Float,$inv,[ref]$v)){throw "CSV $ctx : invalid number '$s'"}
 return $v
}
function Check-Unit([string]$u,[string]$ctx){
 if([string]::IsNullOrWhiteSpace($u)){return}
 $uu=$u.Trim().ToLowerInvariant()
 if($uu -ne $jobUnit){throw "CSV $ctx : unit '$uu' disagrees with job.json length_unit '$jobUnit' (mixed units are forbidden)"}
}
function Check-CoordSys([string]$cs,[string]$ctx){
 if([string]::IsNullOrWhiteSpace($cs)){return}
 $c=$cs.Trim().ToUpperInvariant()
 if($c -notin @('E/N/EL','X/Y/Z')){throw "CSV $ctx : unsupported coord_sys '$cs' (supported: E/N/EL, X/Y/Z)"}
}

# 1. Read lines.csv
$lineRows=@(Import-Csv -LiteralPath $linesPath)
if($lineRows.Count -eq 0){throw "lines.csv has no data rows: $linesPath"}

$tubes=New-Object Collections.Generic.List[string]
$linePts=[ordered]@{}
$lineMeta=[ordered]@{}
$csvRoutes=[ordered]@{}
$rowIdx=1; $recognized=0; $unrec=New-Object Collections.Generic.List[string]

foreach($row in $lineRows){
 $rowIdx++
 $ctx="lines.csv row $rowIdx"
 $lid=if($row.line_id){$row.line_id.Trim()}else{''}
 if(!$lid){throw "$ctx : missing line_id"}
 Check-Unit $row.unit $ctx
 Check-CoordSys $row.coord_sys $ctx
 if($row.origin -and $row.origin.Trim()){
  $op=@($row.origin.Trim() -split '[,; ]+'|?{$_})
  if($op.Count -ne 3){throw "$ctx : origin must have 3 numbers"}
  for($k=0;$k -lt 3;$k++){
   $ov=Parse-Num $op[$k] "$ctx origin[$k]"
   if([math]::Abs($ov-$org[$k]) -gt 1e-4){throw "$ctx : row origin [$($row.origin)] disagrees with job.json origin [$($org -join ',')]"}
  }
 }
 $szRaw=if($row.size_raw){$row.size_raw.Trim()}else{''}
 $odMm=Get-PipeOdMm $szRaw
 if($null -eq $odMm){
  $unrec.Add("$lid ($szRaw)")
  throw "$ctx ($lid): unrecognized pipe size '$szRaw' (use standard DN such as DN50/DN150 or NPS such as 2`"/6`"/2IN)"
 }
 $recognized++
 $radM=$odMm/2000.0

 # Parse polyline points (either 'points' column "x,y,z;x,y,z" or x1,y1,z1,x2,y2,z2)
 $pts=New-Object Collections.Generic.List[object]
 if($row.PSObject.Properties['points'] -and ![string]::IsNullOrWhiteSpace($row.points)){
  foreach($tok in ($row.points -split ';')){
   $tk=$tok.Trim();if(!$tk){continue}
   $c=@($tk -split ',')
   if($c.Count -ne 3){throw "$ctx ($lid): point '$tk' must be x,y,z"}
   $px=(Parse-Num $c[0] "$ctx x")*$scale - $org[0]
   $py=(Parse-Num $c[1] "$ctx y")*$scale - $org[1]
   $pz=(Parse-Num $c[2] "$ctx z")*$scale - $org[2]
   $pts.Add(@($px,$py,$pz))
  }
 }elseif($row.PSObject.Properties['x1'] -and $row.PSObject.Properties['x2']){
  $x1=(Parse-Num $row.x1 "$ctx x1")*$scale-$org[0];$y1=(Parse-Num $row.y1 "$ctx y1")*$scale-$org[1];$z1=(Parse-Num $row.z1 "$ctx z1")*$scale-$org[2]
  $x2=(Parse-Num $row.x2 "$ctx x2")*$scale-$org[0];$y2=(Parse-Num $row.y2 "$ctx y2")*$scale-$org[1];$z2=(Parse-Num $row.z2 "$ctx z2")*$scale-$org[2]
  $pts.Add(@($x1,$y1,$z1));$pts.Add(@($x2,$y2,$z2))
 }else{throw "$ctx ($lid): must provide 'points' or 'x1,y1,z1,x2,y2,z2' columns"}
 if($pts.Count -lt 2){throw "$ctx ($lid): line must have at least 2 points"}

 # Split polyline into 2-point straight segments (required by engine3d.html onR/mid/labels)
 $segLen=0.0
 for($i=1;$i -lt $pts.Count;$i++){
  $a=$pts[$i-1];$b=$pts[$i]
  $d=[math]::Sqrt([math]::Pow($b[0]-$a[0],2)+[math]::Pow($b[1]-$a[1],2)+[math]::Pow($b[2]-$a[2],2))
  if($d -lt 0.001){continue}
  $segLen+=$d
  $escLid=$lid -replace '[\\"]',''
  $tubes.Add('["'+$escLid+'",'+(Fmt $radM)+',['+(Fmt $a[0])+','+(Fmt $a[1])+','+(Fmt $a[2])+','+(Fmt $b[0])+','+(Fmt $b[1])+','+(Fmt $b[2])+']]')
 }

 if(!$linePts.Contains($lid)){$linePts[$lid]=New-Object Collections.Generic.List[object]}
 foreach($pt in $pts){$linePts[$lid].Add($pt)}

 if(!$lineMeta.Contains($lid)){
  $iso=if($row.PSObject.Properties['iso'] -and $row.iso){$row.iso.Trim()}elseif($row.PSObject.Properties['source'] -and $row.source){$row.source.Trim()}else{''}
  $rev=if($row.PSObject.Properties['rev'] -and $row.rev){$row.rev.Trim()}else{''}
  $cls=if($row.PSObject.Properties['pipe_class'] -and $row.pipe_class){$row.pipe_class.Trim()}else{''}
  $lineMeta[$lid]=@{iso=$iso;rev=$rev;size=$szRaw;cls=$cls;len=$segLen}
 }else{$lineMeta[$lid].len+=$segLen}

 if($row.PSObject.Properties['route'] -and ![string]::IsNullOrWhiteSpace($row.route)){
  foreach($rn in ($row.route -split '[,; ]+'|?{$_})){
   if(!$csvRoutes.Contains($rn)){$csvRoutes[$rn]=New-Object Collections.Generic.List[object]}
   foreach($pt in $pts){$csvRoutes[$rn].Add($pt)}
  }
 }
}

# 2. Build routes.json (from job.json routes[] if defined, plus any csv 'route' column)
function Append-CleanPts($dst,$src){
 if($src.Count -eq 0){return}
 $ptsToAdd=$src.ToArray()
 # Auto-reverse segment if its end connects closer to dst tail than its start
 if($dst.Count -gt 0 -and $ptsToAdd.Count -ge 2){
  $tail=$dst[$dst.Count-1]
  $first=$ptsToAdd[0];$last=$ptsToAdd[$ptsToAdd.Count-1]
  $d0=[math]::Sqrt([math]::Pow($first[0]-$tail[0],2)+[math]::Pow($first[1]-$tail[1],2)+[math]::Pow($first[2]-$tail[2],2))
  $d1=[math]::Sqrt([math]::Pow($last[0]-$tail[0],2)+[math]::Pow($last[1]-$tail[1],2)+[math]::Pow($last[2]-$tail[2],2))
  if($d1 -lt $d0 -and $d0 -gt 0.05){[array]::Reverse($ptsToAdd)}
 }
 foreach($p in $ptsToAdd){
  if($dst.Count -gt 0){
   $q=$dst[$dst.Count-1]
   $dd=[math]::Sqrt([math]::Pow($p[0]-$q[0],2)+[math]::Pow($p[1]-$q[1],2)+[math]::Pow($p[2]-$q[2],2))
   if($dd -lt 0.004){continue}
  }
  $dst.Add($p)
 }
}

$RT=[ordered]@{}
foreach($r in @($J.routes)){
 if(!$r -or !$r.name){continue}
 $acc=New-Object Collections.Generic.List[object]
 if($r.join){
  foreach($k in $r.join){
   if(!$RT.Contains($k)){throw "job.json routes: join references missing route '$k'"}
   Append-CleanPts $acc $RT[$k]
  }
 }elseif($r.lines){
  foreach($ln in ($r.lines -split '[,; ]+'|?{$_})){
   if(!$linePts.Contains($ln)){throw "job.json routes '$($r.name)': line '$ln' not found in lines.csv"}
   Append-CleanPts $acc $linePts[$ln]
  }
 }
 if($acc.Count -lt 2){throw "route '$($r.name)' has fewer than 2 points"}
 $RT[$r.name]=$acc
}
foreach($rn in $csvRoutes.Keys){
 if(!$RT.Contains($rn)){
  $acc=New-Object Collections.Generic.List[object]
  Append-CleanPts $acc $csvRoutes[$rn]
  if($acc.Count -ge 2){$RT[$rn]=$acc}
 }
}
$rtJsonParts=New-Object Collections.Generic.List[string]
foreach($k in $RT.Keys){
 $flat=New-Object Collections.Generic.List[string]
 foreach($p in $RT[$k]){$flat.Add((Fmt $p[0]));$flat.Add((Fmt $p[1]));$flat.Add((Fmt $p[2]))}
 $rtJsonParts.Add('"' + ($k -replace '[\\"]','') + '":[' + ($flat -join ',') + ']')
}
[IO.File]::WriteAllText("$o\routes.json",'{'+($rtJsonParts -join ',')+'}',$U8)
[IO.File]::WriteAllText("$o\tubes.json",'['+($tubes -join ',')+']',$U8)

# 3. Write linetab.txt (preserve size_raw verbatim)
$ltRows=New-Object Collections.Generic.List[string]
foreach($lid in $lineMeta.Keys){
 $m=$lineMeta[$lid]
 $ltRows.Add("$lid`t$($m.iso)`t$($m.rev)`t$($m.size)`t$($m.cls)`t0`t0`t$([math]::Round($m.len,1).ToString($inv))`t0")
}
[IO.File]::WriteAllLines("$W\linetab.txt",$ltRows.ToArray(),$U8)

# 4. Read optional equip.csv and build Int16 meshes (strict +/-32.7 m check, never silently clip)
$meshes=[ordered]@{}
function Add-TriMesh([string]$grp,$verts,$tris,[string]$ctx){
 if(!$meshes.Contains($grp)){$meshes[$grp]=@{v=(New-Object Collections.Generic.List[int16]);t=(New-Object Collections.Generic.List[uint16])}}
 $m=$meshes[$grp]
 $base=[int]($m.v.Count/3)
 foreach($pt in $verts){
  for($k=0;$k -lt 3;$k++){
   $c=[double]$pt[$k]
   if([math]::Abs($c) -gt 32.7){
    throw "$ctx : coordinate $([math]::Round($c,2)) m exceeds Int16 mesh limit (+/-32.7 m). Adjust 'origin' in job.json (silent clipping is disabled)."
   }
   $m.v.Add([int16][math]::Round($c*1000.0))
  }
 }
 foreach($idx in $tris){$m.t.Add([uint16]($base+$idx))}
}
function New-BoxMesh([double]$x,[double]$y,[double]$z,[double]$dx,[double]$dy,[double]$dz){
 $x0=$x-$dx/2.0;$x1=$x+$dx/2.0;$y0=$y-$dy/2.0;$y1=$y+$dy/2.0;$z1=$z+$dz
 $v=New-Object Collections.Generic.List[object]
 $v.Add(@($x0,$y0,$z));$v.Add(@($x1,$y0,$z));$v.Add(@($x1,$y1,$z));$v.Add(@($x0,$y1,$z))
 $v.Add(@($x0,$y0,$z1));$v.Add(@($x1,$y0,$z1));$v.Add(@($x1,$y1,$z1));$v.Add(@($x0,$y1,$z1))
 $t=@(0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7)
 return @{v=$v.ToArray();t=$t}
}
function New-CylMesh([double]$x,[double]$y,[double]$z,[double]$dia,[double]$h,[int]$seg=24){
 $r=$dia/2.0;$z1=$z+$h
 $v=New-Object Collections.Generic.List[object]
 $t=New-Object Collections.Generic.List[int]
 for($i=0;$i -lt $seg;$i++){
  $a=2.0*[math]::PI*$i/$seg
  $cx=$x+$r*[math]::Cos($a);$cy=$y+$r*[math]::Sin($a)
  $v.Add(@($cx,$cy,$z));$v.Add(@($cx,$cy,$z1))
 }
 $bc=$seg*2;$tc=$seg*2+1
 $v.Add(@($x,$y,$z));$v.Add(@($x,$y,$z1))
 for($i=0;$i -lt $seg;$i++){
  $a=$i*2;$b=(($i+1)%$seg)*2
  $t.Add($a);$t.Add($b);$t.Add($a+1);$t.Add($b);$t.Add($b+1);$t.Add($a+1)
  $t.Add($bc);$t.Add($b);$t.Add($a)
  $t.Add($tc);$t.Add($a+1);$t.Add($b+1)
 }
 return @{v=$v.ToArray();t=$t.ToArray()}
}

$eqCount=0
if(Test-Path -LiteralPath $equipPath){
 $eqRows=@(Import-Csv -LiteralPath $equipPath)
 $eIdx=1
 foreach($er in $eqRows){
  $eIdx++
  $ctx="equip.csv row $eIdx ($($er.equip_id))"
  if([string]::IsNullOrWhiteSpace($er.equip_id)){continue}
  Check-Unit $er.unit $ctx
  $grp=if($er.group){$er.group.Trim()}else{'EQ'}
  $typ=if($er.type){$er.type.Trim().ToLowerInvariant()}else{'box'}
  $x=(Parse-Num $er.x "$ctx x")*$scale-$org[0]
  $y=(Parse-Num $er.y "$ctx y")*$scale-$org[1]
  $z=(Parse-Num $er.z "$ctx z")*$scale-$org[2]
  $dx=(Parse-Num $er.dx "$ctx dx")*$scale
  $dy=if($er.dy -and $er.dy.Trim()){(Parse-Num $er.dy "$ctx dy")*$scale}else{$dx}
  $dz=(Parse-Num $er.dz "$ctx dz")*$scale
  if($typ -eq 'cylinder' -or $typ -eq 'cyl'){
   $mesh=New-CylMesh $x $y $z $dx $dz 24
  }elseif($typ -eq 'box'){
   $mesh=New-BoxMesh $x $y $z $dx $dy $dz
  }else{throw "$ctx : unsupported type '$typ' (supported: box, cylinder)"}
  Add-TriMesh $grp $mesh.v $mesh.t $ctx
  $eqCount++
 }
}

$ms=New-Object IO.MemoryStream
$bw=New-Object IO.BinaryWriter $ms
$gJson=New-Object Collections.Generic.List[string]
foreach($g in $meshes.Keys){
 $m=$meshes[$g]
 $nv=[int]($m.v.Count/3);$nt=$m.t.Count
 $gJson.Add('["'+($g -replace '[\\"]','')+'",'+$nv+','+$nt+']')
 foreach($val in $m.v){$bw.Write([int16]$val)}
 if($m.v.Count % 2 -eq 1){$bw.Write([int16]0)}
 foreach($idx in $m.t){$bw.Write([uint16]$idx)}
 if($m.t.Count % 2 -eq 1){$bw.Write([uint16]0)}
}
$bw.Flush()
$raw=$ms.ToArray()
$gzMs=New-Object IO.MemoryStream
if($raw.Length -gt 0){
 $gz=New-Object IO.Compression.GZipStream($gzMs,[IO.Compression.CompressionLevel]::Optimal,$true)
 $gz.Write($raw,0,$raw.Length)
 $gz.Dispose()
}
$b64=if($gzMs.Length -gt 0){[Convert]::ToBase64String($gzMs.ToArray())}else{''}
[IO.File]::WriteAllText("$o\groups.json",'['+($gJson -join ',')+']',$U8)
[IO.File]::WriteAllText("$o\geo.b64",$b64,$U8)
[IO.File]::WriteAllText("$o\geo_meta.json",'{"scale":0.001,"source":"csv"}',$U8)
foreach($stale in @("$o\fittings.json","$o\route_rads.json")){if(Test-Path -LiteralPath $stale){Remove-Item -LiteralPath $stale -Force}}

"CSV import OK: lines=$($lineMeta.Count) segments=$($tubes.Count) routes=$($RT.Count) equip=$eqCount size_recognized=$recognized/$($lineRows.Count) (100%)"
