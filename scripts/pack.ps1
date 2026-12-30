# Writes the finished single-file pages. calc.js is the only copy of the calculation; both pages get it from there.
# -Only2D / -Only3D: pack just one page.  -SkipAudit: bypass pre-pack 0.15 m route envelope audit (prints warning).
param([Parameter(Mandatory)][string]$Job,[switch]$Only2D,[switch]$Only3D,[switch]$SkipAudit)
. "$PSScriptRoot\common.ps1"; $J=Read-Job $Job; $W=$J.work;$sc=$J.scene_dir;$rd={param($p)[IO.File]::ReadAllText($p)}
if($Only2D -and $Only3D){throw 'cannot combine -Only2D and -Only3D'}
$calc=& $rd "$sc\calc.js"
foreach($k in 'function calc(','function why(','var CASES=','var PAR=','var D=','var VT='){if(!$calc.Contains($k)){throw "calc.js: '$k' is missing"}}
function Write-Page($t,$out,$what){
 $left=@([regex]::Matches($t,'__[A-Z0-9_]+__')|%{$_.Value}|select -Unique);if($left){throw "$what : placeholders left: $($left -join ' ')"}
 if($t -match '(?i)<script[^>]+src=|<link[^>]+href='){throw "$what : the page must not load anything from outside"}
 $dir=Split-Path $out;if(!(Test-Path -LiteralPath $dir)){[void](New-Item -ItemType Directory -Force $dir)}
 [IO.File]::WriteAllText($out,$t,$U8);"$out  $([math]::Round($t.Length/1mb,2)) MB"}
$wrote=0
if($Only2D -and !$J.page2d){throw 'job.json has no page2d configured'}
if($Only3D -and !$J.page3d){throw 'job.json has no page3d configured'}
if($J.page2d -and !$Only3D){
 if(!(Test-Path -LiteralPath $J.page2d.template)){throw "2D template not found: $($J.page2d.template)"}
 $t=(& $rd $J.page2d.template);if(!$t.Contains('__CALC__')){throw '2D template has no __CALC__'}
 Write-Page $t.Replace('__CALC__',$calc) $J.page2d.out '2D page';$wrote++}
if($J.page3d -and !$Only2D){$p=$J.page3d
 # Core 3D files (groups.json, geo.b64, fittings.json, route_rads.json & geo_meta.json are optional for CSV/legacy jobs)
 $req=@("$W\linetab.txt","$sc\notes.html","$sc\scene.js","$W\out3d\tubes.json","$W\out3d\routes.json")
 $miss=@($req|?{!(Test-Path -LiteralPath $_)})
 if($miss.Count){throw "3D page: missing required file(s): $($miss -join '; '). Next step: run scripts\import_csv.ps1 -Job <job.json> (CSV schematic/ISO 3D) or scripts\nw_run.ps1 -> iso_check.ps1 -> build3d.ps1 (Navisworks 3D), or pass -Only2D."}
 $groupsRaw=if(Test-Path -LiteralPath "$W\out3d\groups.json"){& $rd "$W\out3d\groups.json"}else{'[]'}
 $geoRaw=if(Test-Path -LiteralPath "$W\out3d\geo.b64"){& $rd "$W\out3d\geo.b64"}else{''}
 $fittingsRaw=if(Test-Path -LiteralPath "$W\out3d\fittings.json"){& $rd "$W\out3d\fittings.json"}else{'[]'}
 $routeRadsRaw=if(Test-Path -LiteralPath "$W\out3d\route_rads.json"){& $rd "$W\out3d\route_rads.json"}else{'{}'}
 $geoScale=0.001
 $geoMetaExists=Test-Path -LiteralPath "$W\out3d\geo_meta.json"
 $geoClipCount=0
 if($geoMetaExists){
  try{
   $gmObj=(& $rd "$W\out3d\geo_meta.json")|ConvertFrom-Json
   if($null -ne $gmObj.scale -and [double]$gmObj.scale -gt 0){$geoScale=[double]$gmObj.scale}
   if($null -ne $gmObj.clip){$geoClipCount=[int]$gmObj.clip}
  }catch{throw "3D page: invalid geo_meta.json: $($_.Exception.Message)"}
 }
 $ltRows=@([IO.File]::ReadAllLines("$W\linetab.txt")|?{$_})
 $ltSet=New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
 foreach($row in $ltRows){[void]$ltSet.Add(($row -split "`t")[0])}
 $tubesRaw=& $rd "$W\out3d\tubes.json"
 $routesRaw=& $rd "$W\out3d\routes.json"
 $tubeLines=@([regex]::Matches($tubesRaw,'\["([^"]+)"')|%{$_.Groups[1].Value}|select -Unique)
 $notInLt=@($tubeLines|?{!$ltSet.Contains($_)})
 if($notInLt.Count){throw "3D page: line(s) in tubes.json missing from linetab.txt (would be invisible): $($notInLt -join ', ')"}
 $hasModels=(Get-JobModels $J).Count -gt 0
 $geoMode=if($J.geometry_mode){$J.geometry_mode.Trim().ToLowerInvariant()}elseif($hasModels){'model'}else{'schematic'}
 if($geoMode -notin @('model','iso','schematic')){throw "job.json: geometry_mode must be model, iso, or schematic (got '$geoMode')"}
 if($geoMode -eq 'model'){
  if(!$geoMetaExists){throw "3D page (L3 model): missing $W\out3d\geo_meta.json. Re-run scripts\build3d.ps1 -Job <job.json> without Int16 clip errors before packing."}
  if(($groupsRaw -replace '\s','') -ne '[]' -and [string]::IsNullOrWhiteSpace($geoRaw)){throw "3D page (L3 model): groups.json is non-empty but geo.b64 is missing or empty. Re-run scripts\build3d.ps1."}
  if($geoClipCount -gt 0){"WARNING (L3 model): geo_meta.json reports clip=$geoClipCount (built with -AllowClip); mesh coordinates were clamped."}
 }
 $sceneRaw=& $rd "$sc\scene.js"
 function Get-JsFuncBody([string]$src,[string]$name){
  $m=[regex]::Match($src,"function\s+$name\s*\([^)]*\)\s*\{")
  if(!$m.Success){return ''}
  $depth=1;$idx=$m.Index+$m.Length;$start=$idx
  while($idx -lt $src.Length -and $depth -gt 0){
   $ch=$src[$idx]
   if($ch -eq '{'){$depth++}elseif($ch -eq '}'){$depth--}
   $idx++
  }
  if($depth -eq 0){return $src.Substring($start,$idx-$start-1)}
  return $src.Substring($start)
 }
 if($geoMode -eq 'model'){
  $fixBody=Get-JsFuncBody $sceneRaw 'fixRoutes'
  if($fixBody -match '(?:RT[\.\[]|\.push\s*\(\s*\[|\.concat\s*\(\s*\[)'){
   "WARN (L3 model): scene.js fixRoutes() modifies RT. Never hand-draw approximations for lines that exist in the 3D model; reserve fixRoutes() strictly for unmodeled equipment interiors."
  }
 }
 # Pre-pack 0.15 m route envelope audit gate (enabled by default for L3 model mode)
 $auditMode=if($J.audit_mode){$J.audit_mode.Trim().ToLowerInvariant()}elseif($geoMode -eq 'model'){'fail'}else{'off'}
 if($auditMode -notin @('fail','warn','off')){throw "job.json: audit_mode must be fail, warn, or off (got '$auditMode')"}
 if($auditMode -ne 'off'){
  if($SkipAudit){
   "WARNING (-SkipAudit): pre-pack route envelope audit skipped (mode=$auditMode)"
  }else{
   $requireRads=($geoMode -eq 'model')
   if($requireRads -and ($routesRaw -replace '\s','') -ne '{}' -and !(Test-Path -LiteralPath "$W\out3d\route_rads.json")){
    throw "3D page (L3 model): missing $W\out3d\route_rads.json required for route envelope audit. Re-run scripts\build3d.ps1 -Job <job.json>."
   }
   if(!('RouteAudit' -as [type])){Add-Type -Path "$PSScriptRoot\AUDIT.cs" -ErrorAction Stop}
   $auditStep=if($null -ne $J.audit_step){[double]$J.audit_step}else{0.15}
   $auditMaxEx=if($null -ne $J.audit_max_excess){[double]$J.audit_max_excess}else{0.04}
   $auditRelOd=if($null -ne $J.audit_rel_od){[double]$J.audit_rel_od}else{0.0}
   $coreFac=if($null -ne $J.core_radius_factor){[double]$J.core_radius_factor}else{0.78}
   $ares=[RouteAudit]::Check($tubesRaw,$fittingsRaw,$routesRaw,$routeRadsRaw,$auditStep,$auditMaxEx,$auditRelOd,$coreFac,$requireRads)
   if($ares.routesChecked -gt 0){
    "route_audit ($auditMode): routes=$($ares.routesChecked) samples=$($ares.samplesChecked) worst_excess=$([math]::Round($ares.worstExcess,4)) m ($($ares.worstRoute)) cap=${auditMaxEx}m"
    foreach($iss in $ares.issues){"  AUDIT VIOLATION $($iss.route) [$($iss.reason)] @ s=$([math]::Round($iss.station,2))m excess=$([math]::Round($iss.excess,4))m > eff_tol=$([math]::Round($iss.tol,4))m pos=($([math]::Round($iss.x,3)),$([math]::Round($iss.y,3)),$([math]::Round($iss.z,3))) count=$($iss.violations)"}
    if($ares.failedRoutes -gt 0 -and $auditMode -eq 'fail'){
     $first=$ares.issues[0]
     throw "3D page: pre-pack route envelope audit FAILED ($($ares.failedRoutes) route(s); e.g. $($first.route) [$($first.reason)] excess=$([math]::Round($first.excess,4)) m > eff_tol=$([math]::Round($first.tol,4)) m; cap=${auditMaxEx} m, small-bore tightened to max(0.008m, 0.25*OD)). Fix routes via job.json/NET.Join, tune audit_rel_od for relative tolerance (insulated/small-bore), or pass -SkipAudit to inspect."
    }
   }
  }
 }
 $inv=[Globalization.CultureInfo]::InvariantCulture
 $def="`nfunction def(i){var p={},k;for(k in D)p[k]=D[k];for(k in CASES[i].p)p[k]=CASES[i].p[k];return p}"
 $lt='['+(@($ltRows|%{'["'+((($_ -replace '[\\"]','') -split "`t") -join '","')+'"]'}) -join ',')+']'
 $t=& $rd "$PSScriptRoot\..\assets\engine3d.html"
 $rep=[ordered]@{
  '__TITLE__'=$p.title;
  '__SUB__'=$p.sub;
  '__CASES_H__'=$(if($p.cases_h){$p.cases_h}else{'运行工况'});
  '__MODES_H__'=$(if($p.modes_h){$p.modes_h}else{'流程演示'});
  '__FAT__'=$(if($p.fat){$p.fat}else{'小口径管加粗显示'});
  '__FOLLOW__'=$(if($p.follow){$p.follow}else{'沿流程跟踪'});
  '__GEO_MODE__'=$geoMode;
  '__GEO_SCALE__'=$geoScale.ToString('0.######',$inv);
  '__NOTES__'=(& $rd "$sc\notes.html");
  '__CALC__'=$calc+$def;
  '__SCENE__'=$sceneRaw;
  '__LINES__'=$lt;
  '__GROUPS__'=$groupsRaw;
  '__TUBES__'=$tubesRaw;
  '__ROUTES__'=$routesRaw;
  '__ROUTE_RADS__'=$routeRadsRaw;
  '__GEO__'=$geoRaw
 }
 foreach($k in $rep.Keys){if($null -eq $rep[$k]){throw "job.json: page3d has no value for $k"};$t=$t.Replace($k,[string]$rep[$k])}
 Write-Page $t $p.out '3D page';$wrote++}
if(!$wrote){throw 'job.json has neither page2d nor page3d configured'}
