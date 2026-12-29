# Writes the finished single-file pages. calc.js is the only copy of the calculation; both pages get it from there.
# -Only2D / -Only3D: pack just one page.
param([Parameter(Mandatory)][string]$Job,[switch]$Only2D,[switch]$Only3D)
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
 # Core 3D files (groups.json & geo.b64 are optional for pipes-only CSV jobs)
 $req=@("$W\linetab.txt","$sc\notes.html","$sc\scene.js","$W\out3d\tubes.json","$W\out3d\routes.json")
 $miss=@($req|?{!(Test-Path -LiteralPath $_)})
 if($miss.Count){throw "3D page: missing required file(s): $($miss -join '; '). Next step: run scripts\import_csv.ps1 -Job <job.json> (CSV schematic/ISO 3D) or scripts\nw_run.ps1 -> iso_check.ps1 -> build3d.ps1 (Navisworks 3D), or pass -Only2D."}
 $groupsRaw=if(Test-Path -LiteralPath "$W\out3d\groups.json"){& $rd "$W\out3d\groups.json"}else{'[]'}
 $geoRaw=if(Test-Path -LiteralPath "$W\out3d\geo.b64"){& $rd "$W\out3d\geo.b64"}else{''}
 $ltRows=@([IO.File]::ReadAllLines("$W\linetab.txt")|?{$_})
 $ltSet=New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
 foreach($row in $ltRows){[void]$ltSet.Add(($row -split "`t")[0])}
 $tubesRaw=& $rd "$W\out3d\tubes.json"
 $tubeLines=@([regex]::Matches($tubesRaw,'\["([^"]+)"')|%{$_.Groups[1].Value}|select -Unique)
 $notInLt=@($tubeLines|?{!$ltSet.Contains($_)})
 if($notInLt.Count){throw "3D page: line(s) in tubes.json missing from linetab.txt (would be invisible): $($notInLt -join ', ')"}
 $geoMode=if($J.geometry_mode){$J.geometry_mode.Trim().ToLowerInvariant()}elseif($J.model){'model'}else{'schematic'}
 if($geoMode -notin @('model','iso','schematic')){throw "job.json: geometry_mode must be model, iso, or schematic (got '$geoMode')"}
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
  '__NOTES__'=(& $rd "$sc\notes.html");
  '__CALC__'=$calc+$def;
  '__SCENE__'=(& $rd "$sc\scene.js");
  '__LINES__'=$lt;
  '__GROUPS__'=$groupsRaw;
  '__TUBES__'=$tubesRaw;
  '__ROUTES__'=(& $rd "$W\out3d\routes.json");
  '__GEO__'=$geoRaw
 }
 foreach($k in $rep.Keys){if($null -eq $rep[$k]){throw "job.json: page3d has no value for $k"};$t=$t.Replace($k,[string]$rep[$k])}
 Write-Page $t $p.out '3D page';$wrote++}
if(!$wrote){throw 'job.json has neither page2d nor page3d configured'}
