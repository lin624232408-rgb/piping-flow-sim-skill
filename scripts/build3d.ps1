# Links the dumped components into a network, finds the flow routes, reduces the meshes. Writes work\out3d\*.
# -RoutesOnly: skip the meshes while you are still working on the routes.  -Free '^W-301$': list open ends of those lines.
param([Parameter(Mandatory)][string]$Job,[switch]$RoutesOnly,[string]$Free,[switch]$AllowClip)
. "$PSScriptRoot\common.ps1"; $J=Read-Job $Job; $W=$J.work;$o="$W\out3d";[void](New-Item -ItemType Directory -Force $o)
$b=[regex]::Replace([IO.File]::ReadAllText("$PSScriptRoot\BLD.cs"),'(?m)^using [^\r\n]+[\r\n]+','')
$a=[regex]::Replace([IO.File]::ReadAllText("$PSScriptRoot\AUDIT.cs"),'(?m)^using [^\r\n]+[\r\n]+','')
Add-Type -TypeDefinition ('using System.IO.Compression;'+[IO.File]::ReadAllText("$PSScriptRoot\NET.cs")+"`n"+$b+"`n"+$a) -ReferencedAssemblies System.Core -ErrorAction Stop
[NET]::Reset();[BLD]::Reset()
$lineBins=@(Get-LineBins $J)
if($lineBins.Count -eq 0){throw "no line .bin files matched '$($J.line_regex)' in $W\geo"}
foreach($f in $lineBins){[NET]::Load($f.FullName,(Get-LineName $f))}
$gap=if($J.link_gap){[double]$J.link_gap}else{.008};[NET]::Link($gap)
# Optional dead-end dummy-leg detection (warn by default; opt-in prune via job.json "prune_dummy_legs": true)
$pruneDummy=($null -ne $J.prune_dummy_legs) -and [bool]$J.prune_dummy_legs
$dlMaxLen=if($null -ne $J.dummy_leg_max_len){[double]$J.dummy_leg_max_len}else{3.5}
$dlMinNps=if($null -ne $J.dummy_leg_min_nps){[double]$J.dummy_leg_min_nps}else{2.5}
$dlKeep=if($J.dummy_leg_keep_regex){[string]$J.dummy_leg_keep_regex}else{''}
$dlCnt=[NET]::PruneDummyLegs($dlMaxLen,$dlMinNps,(!$pruneDummy),$dlKeep)
$tot=[NET]::TotalItems;$rec=[NET]::RecognizedItems;$sup=[NET]::SupportItems;$unr=[NET]::UnrecognizedItems
$rate=if(($rec+$unr) -gt 0){[math]::Round(100.0*$rec/($rec+$unr),1)}else{100.0}
"components $([NET]::C.Count)  supports $sup  unrecognized $unr  size_recognition $rec/$($rec+$unr) ($rate%)  joints $([NET]::E.Count)"
if($dlCnt -gt 0){
 if($pruneDummy){"pruned_dummy_legs $dlCnt -> SUP (max_len=${dlMaxLen}m, min_nps=${dlMinNps}`"):";[NET]::DummyLegSamples|%{"  - $_"}}
 else{"WARN dummy_leg_candidates $dlCnt (not pruned; set `"prune_dummy_legs`": true in job.json to move to SUP, or `"dummy_leg_keep_regex`" to whitelist):";[NET]::DummyLegSamples|%{"  - $_"}}}
if($unr -gt 0){"WARN unrecognized non-support items (not placed into SUP):";[NET]::UnrecognizedSamples|%{"  - $_"}}
if($Free){[NET]::Free(0.5)|?{($_ -split ' ')[0] -match $Free}|sort}
$RT=[ordered]@{};$temp=@();$fail=0
foreach($r in $J.routes){
 $q=$null
 if($r.join){
  $parts=New-Object 'System.Collections.Generic.List[Rt]'
  $bad=$false
  foreach($k in $r.join){
   if(!$RT.Contains($k) -or $RT[$k].p.Count -eq 0){$bad=$true;$fail++;"$($r.name) JOIN FAILED: missing or empty '$k'"}
   else{$parts.Add($RT[$k])}
  }
  if(!$bad){
   $viaPts=$null
   if($r.vias){
    $viaPts=New-Object 'System.Collections.Generic.List[double[]]'
    foreach($vp in $r.vias){
     if($null -ne $vp -and $vp.Count -eq 3){$viaPts.Add([double[]]@([double]$vp[0],[double]$vp[1],[double]$vp[2]))}
     else{$viaPts.Add($null)}
    }
   }elseif($r.via -and $r.via.Count -eq 3){
    $viaPts=New-Object 'System.Collections.Generic.List[double[]]'
    $viaPts.Add([double[]]@([double]$r.via[0],[double]$r.via[1],[double]$r.via[2]))
   }
   $autoOrtho=if($null -ne $r.auto_ortho){[bool]$r.auto_ortho}else{$true}
   $q=[NET]::Join($parts,$viaPts,$autoOrtho)
   $RT[$r.name]=$q
   if($q.err -match 'JOIN FAILED'){
    $fail++
    "$($r.name) $($q.err)"
   }else{
    $note=if($q.err){" ($($q.err))"}else{''}
    "$($r.name) = $($r.join -join ' + ')  $([math]::Round($q.len,1)) m$note"
   }
  }
 }else{
  $q=[NET]::Route($r.lines,[double[]]$r.from,[double[]]$r.to);$RT[$r.name]=$q
  if($q.err -match 'NO PATH'){$fail++}
  $warn=''
  foreach($m in [regex]::Matches([string]$q.err,'d[st]=([\d.]+)')){if([double]$m.Groups[1].Value -gt 0.3){$warn='  WARN: start/end > 0.3 m from pipe';break}}
  "$($r.name) $([math]::Round($q.len,1)) m [$($q.lines -join '>')] $($q.err)$warn"+$(if($J.tag_regex -and $q.p.Count -gt 1){'  tags: '+[NET]::Hit($q,$J.tag_regex)})}
 if($r.temp){$temp+=$r.name}}
$temp|%{$RT.Remove($_)}
if($fail){
 foreach($rf in @("$o\routes.json","$o\route_rads.json")){if(Test-Path -LiteralPath $rf){Remove-Item -LiteralPath $rf -Force}}
 "$fail ROUTE(S) FAILED - routes.json not written (old file removed)";exit 1}
$coreFac=if($null -ne $J.core_radius_factor){[double]$J.core_radius_factor}else{0.78}
$routesJson='{'+(@($RT.Keys|%{"`"$_`":"+[BLD]::Poly($RT[$_].p)}) -join ',')+'}'
$routeRadsJson='{'+(@($RT.Keys|%{"`"$_`":"+[BLD]::Floats([NET]::CoreRadii($RT[$_],$coreFac))}) -join ',')+'}'
[IO.File]::WriteAllText("$o\routes.json",$routesJson,$U8)
[IO.File]::WriteAllText("$o\route_rads.json",$routeRadsJson,$U8)
if($RoutesOnly){return}
[BLD]::MaxCoord=if($null -ne $J.flyer_max_coord){[double]$J.flyer_max_coord}else{120.0}
[BLD]::MaxEdge=if($null -ne $J.flyer_max_edge){[double]$J.flyer_max_edge}else{40.0}
[BLD]::Lines()
$allGeo=@(Get-GeoBins $J)
foreach($e in $J.equip){
 $matched=@(Select-UniqueBins @($allGeo|?{$_.Name -like $e.file -and (!$e.skip -or $_.Name -notmatch $e.skip)}))
 if($matched.Count -eq 0){throw "equip '$($e.file)' (group $($e.group)) matched 0 files in $W\geo"}
 foreach($f in $matched){
  $rule=@($e.split);$grp=$e.group
  $fn=[Func[string,string]]{param($p) foreach($r in $rule){if($r -and $p -match $r.match){return $r.group}};$grp}.GetNewClosure()
  [BLD]::File($f.FullName,$fn,[double]$e.cell,[double]$e.min)}}
$reqScale=if($null -ne $J.mesh_scale){[double]$J.mesh_scale}else{0.0}
$bin=[BLD]::Bin("$o\geo.b64",$reqScale) -split "`n"
if([BLD]::Clip -and !$AllowClip){
 foreach($stale in @("$o\geo.b64","$o\groups.json","$o\geo_meta.json","$o\tubes.json","$o\fittings.json")){if(Test-Path -LiteralPath $stale){Remove-Item -LiteralPath $stale -Force}}
 $limM=[math]::Round(32767.0*[BLD]::Scale,3)
 $hint=if([BLD]::Scale -lt 0.002){"Adjust 'origin' or set 'mesh_scale': 0.002 in job.json"}else{"Move 'origin' closer to the unit center or set 'mesh_scale' > $([BLD]::Scale) in job.json"}
 throw "$([BLD]::Clip) coordinates lie beyond +/-$limM m from origin (scale=$([BLD]::Scale) m, span=$([math]::Round([BLD]::MaxSpan,2)) m, max_abs=$([math]::Round([BLD]::MaxAbs,2)) m). $hint, or re-run with -AllowClip to override."}
$tubesJson=[BLD]::Tubes()
$fittingsJson=[BLD]::Fittings()
[IO.File]::WriteAllText("$o\groups.json",$bin[0],$U8)
[IO.File]::WriteAllText("$o\tubes.json",$tubesJson,$U8)
[IO.File]::WriteAllText("$o\fittings.json",$fittingsJson,$U8)
$inv=[Globalization.CultureInfo]::InvariantCulture
$metaJson='{"scale":'+([BLD]::Scale.ToString('0.######',$inv))+',"max_span":'+([math]::Round([BLD]::MaxSpan,3).ToString($inv))+',"max_abs":'+([math]::Round([BLD]::MaxAbs,3).ToString($inv))+',"flyer_items":'+[BLD]::FlyerItems+',"flyer_tris":'+[BLD]::FlyerTris+',"clip":'+[BLD]::Clip+'}'
[IO.File]::WriteAllText("$o\geo_meta.json",$metaJson,$U8)
[BLD]::M|group name|?{$_.Name -notmatch '^L:'}|%{"$($_.Name) triangles $((($_.Group|%{$_.t.Count}|measure -Sum).Sum)/3)"}
if([BLD]::FlyerItems -gt 0 -or [BLD]::FlyerTris -gt 0){"flyer_filter dropped items=$([BLD]::FlyerItems) tris=$([BLD]::FlyerTris) (max_coord=$([BLD]::MaxCoord)m, max_edge=$([BLD]::MaxEdge)m)"}
if([BLD]::Clip){$limM=[math]::Round(32767.0*[BLD]::Scale,3);"WARNING (-AllowClip): $([BLD]::Clip) coordinates lay beyond $limM m from origin and were clamped"}
"mesh_scale $([BLD]::Scale) m  span $([math]::Round([BLD]::MaxSpan,2)) m  max_abs $([math]::Round([BLD]::MaxAbs,2)) m  geometry $([math]::Round((Get-Item "$o\geo.b64").Length/1mb,1)) MB"
if($RT.Count -gt 0){
 $auditStep=if($null -ne $J.audit_step){[double]$J.audit_step}else{0.15}
 $auditMaxEx=if($null -ne $J.audit_max_excess){[double]$J.audit_max_excess}else{0.04}
 $auditRelOd=if($null -ne $J.audit_rel_od){[double]$J.audit_rel_od}else{0.0}
 $ares=[RouteAudit]::Check($tubesJson,$fittingsJson,$routesJson,$routeRadsJson,$auditStep,$auditMaxEx,$auditRelOd,$coreFac,$true)
 "route_audit routes=$($ares.routesChecked) samples=$($ares.samplesChecked) worst_excess=$([math]::Round($ares.worstExcess,4)) m ($($ares.worstRoute)) failed=$($ares.failedRoutes) (step=${auditStep}m, cap=${auditMaxEx}m, small-bore=max(0.008m,0.25*OD))"
 foreach($iss in $ares.issues){"  AUDIT VIOLATION $($iss.route) [$($iss.reason)] @ s=$([math]::Round($iss.station,2))m excess=$([math]::Round($iss.excess,4))m > eff_tol=$([math]::Round($iss.tol,4))m pos=($([math]::Round($iss.x,3)),$([math]::Round($iss.y,3)),$([math]::Round($iss.z,3))) count=$($iss.violations)"}}
