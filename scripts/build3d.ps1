# Links the dumped components into a network, finds the flow routes, reduces the meshes. Writes work\out3d\*.
# -RoutesOnly: skip the meshes while you are still working on the routes.  -Free '^W-301$': list open ends of those lines.
param([Parameter(Mandatory)][string]$Job,[switch]$RoutesOnly,[string]$Free,[switch]$AllowClip)
. "$PSScriptRoot\common.ps1"; $J=Read-Job $Job; $W=$J.work;$o="$W\out3d";[void](New-Item -ItemType Directory -Force $o)
$b=[regex]::Replace([IO.File]::ReadAllText("$PSScriptRoot\BLD.cs"),'(?m)^using [^\r\n]+[\r\n]+','')
Add-Type -TypeDefinition ('using System.IO.Compression;'+[IO.File]::ReadAllText("$PSScriptRoot\NET.cs")+"`n"+$b) -ReferencedAssemblies System.Core -ErrorAction Stop
$lineBins=@(Get-LineBins $J)
if($lineBins.Count -eq 0){throw "no line .bin files matched '$($J.line_regex)' in $W\geo"}
foreach($f in $lineBins){[NET]::Load($f.FullName,(Get-LineName $f))}
$gap=if($J.link_gap){[double]$J.link_gap}else{.008};[NET]::Link($gap)
$tot=[NET]::TotalItems;$rec=[NET]::RecognizedItems;$sup=[NET]::SupportItems;$unr=[NET]::UnrecognizedItems
$rate=if(($rec+$unr) -gt 0){[math]::Round(100.0*$rec/($rec+$unr),1)}else{100.0}
"components $([NET]::C.Count)  supports $sup  unrecognized $unr  size_recognition $rec/$($rec+$unr) ($rate%)  joints $([NET]::E.Count)"
if($unr -gt 0){"WARN unrecognized non-support items (not placed into SUP):";[NET]::UnrecognizedSamples|%{"  - $_"}}
if($Free){[NET]::Free(0.5)|?{($_ -split ' ')[0] -match $Free}|sort}
$RT=[ordered]@{};$temp=@();$fail=0
foreach($r in $J.routes){
 $q=$null
 if($r.join){
  $q=New-Object Rt;$bad=$false
  foreach($k in $r.join){if(!$RT.Contains($k) -or $RT[$k].p.Count -eq 0){$bad=$true;$fail++;"$($r.name) JOIN FAILED: missing or empty '$k'"}else{$q.p.AddRange($RT[$k].p)}}
  $RT[$r.name]=$q;if(!$bad){"$($r.name) = $($r.join -join ' + ')"}
 }else{
  $q=[NET]::Route($r.lines,[double[]]$r.from,[double[]]$r.to);$RT[$r.name]=$q
  if($q.err -match 'NO PATH'){$fail++}
  $warn=''
  foreach($m in [regex]::Matches([string]$q.err,'d[st]=([\d.]+)')){if([double]$m.Groups[1].Value -gt 0.3){$warn='  WARN: start/end > 0.3 m from pipe';break}}
  "$($r.name) $([math]::Round($q.len,1)) m [$($q.lines -join '>')] $($q.err)$warn"+$(if($J.tag_regex -and $q.p.Count -gt 1){'  tags: '+[NET]::Hit($q,$J.tag_regex)})}
 if($r.temp){$temp+=$r.name}}
$temp|%{$RT.Remove($_)}
if($fail){
 if(Test-Path -LiteralPath "$o\routes.json"){Remove-Item -LiteralPath "$o\routes.json" -Force}
 "$fail ROUTE(S) FAILED - routes.json not written (old file removed)";exit 1}
$inv=[Globalization.CultureInfo]::InvariantCulture
[IO.File]::WriteAllText("$o\routes.json",'{'+(@($RT.Keys|%{"`"$_`":"+[BLD]::Poly($RT[$_].p)}) -join ',')+'}')
if($RoutesOnly){return}
[BLD]::Lines()
$allGeo=@(Get-GeoBins $J)
foreach($e in $J.equip){
 $matched=@(Select-UniqueBins @($allGeo|?{$_.Name -like $e.file -and (!$e.skip -or $_.Name -notmatch $e.skip)}))
 if($matched.Count -eq 0){throw "equip '$($e.file)' (group $($e.group)) matched 0 files in $W\geo"}
 foreach($f in $matched){
  $rule=@($e.split);$grp=$e.group
  $fn=[Func[string,string]]{param($p) foreach($r in $rule){if($r -and $p -match $r.match){return $r.group}};$grp}.GetNewClosure()
  [BLD]::File($f.FullName,$fn,[double]$e.cell,[double]$e.min)}}
if([BLD]::Clip -and !$AllowClip){throw "$([BLD]::Clip) coordinates lie beyond +/-32.767 m from origin (mesh would be distorted). Adjust 'origin' in job.json or re-run with -AllowClip to override."}
$bin=[BLD]::Bin("$o\geo.b64") -split "`n";[IO.File]::WriteAllText("$o\groups.json",$bin[0]);[IO.File]::WriteAllText("$o\tubes.json",[BLD]::Tubes())
[BLD]::M|group name|?{$_.Name -notmatch '^L:'}|%{"$($_.Name) triangles $((($_.Group|%{$_.t.Count}|measure -Sum).Sum)/3)"}
if([BLD]::Clip){"WARNING (-AllowClip): $([BLD]::Clip) coordinates lay beyond 32.767 m from origin and were clamped"}
"geometry $([math]::Round((Get-Item "$o\geo.b64").Length/1mb,1)) MB"
