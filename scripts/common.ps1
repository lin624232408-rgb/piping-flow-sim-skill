# Shared by every script. Paths in job.json may be absolute or relative to job.json.
$ErrorActionPreference='Stop'
function Read-Job([string]$File){
 $f=(Resolve-Path -LiteralPath $File).Path;$j=[IO.File]::ReadAllText($f)|ConvertFrom-Json;$base=Split-Path $f
 $full={param($p)
  $p=$p.Trim()
  if($p -match '^[A-Za-z]:(?![\\/])'){throw "job.json: drive-relative path is not allowed: '$p' (use an absolute path like C:\... or a path relative to job.json)"}
  if([IO.Path]::IsPathRooted($p)){$p}else{[IO.Path]::GetFullPath((Join-Path $base $p))}}
 if(!$j.work -or [string]::IsNullOrWhiteSpace([string]$j.work)){$j|Add-Member work 'work' -Force}
 foreach($k in 'work','model','iso_dir','scene_dir','csv_lines','csv_equip','navisworks_dir'){
  if($j.PSObject.Properties[$k]){
   if([string]::IsNullOrWhiteSpace([string]$j.$k)){$j.$k=''}
   else{$j.$k=& $full ([string]$j.$k)}
  }
 }
 if($j.PSObject.Properties['models'] -and $null -ne $j.models){
  $ml=New-Object Collections.Generic.List[string]
  foreach($m in @($j.models)){
   if(![string]::IsNullOrWhiteSpace([string]$m)){$ml.Add((& $full ([string]$m)))}
  }
  $j.models=$ml.ToArray()
 }
 foreach($k in 'page3d','page2d'){if($j.$k){foreach($q in 'out','template'){if($j.$k.$q){$j.$k.$q=& $full $j.$k.$q}}}}
 if(@($j.origin).Count -ne 3){throw 'job.json: origin must be [E, N, EL] in metres'}
 [void](New-Item -ItemType Directory -Force $j.work);$j}
# Returns deduplicated ordered list of configured Navisworks model paths (from 'model' and/or 'models[]')
function Get-JobModels($J){
 $out=New-Object Collections.Generic.List[string]
 $seen=New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
 if($J -and $J.PSObject.Properties['model'] -and ![string]::IsNullOrWhiteSpace([string]$J.model)){
  $p=([string]$J.model).Trim()
  if($seen.Add($p)){$out.Add($p)}
 }
 if($J -and $J.PSObject.Properties['models'] -and $null -ne $J.models){
  foreach($m in @($J.models)){
   if(![string]::IsNullOrWhiteSpace([string]$m)){
    $p=([string]$m).Trim()
    if($seen.Add($p)){$out.Add($p)}
   }
  }
 }
 return $out.ToArray()
}
# "W-201~2" is a second piece of the same line found elsewhere in the tree
function Get-LineName($bin){$bin.BaseName -replace '~\d+$',''}
# Prefer geo\<id>\*.bin; fall back to legacy flat geo\*.bin only when no subfolders exist. Never mix both.
function Get-GeoBins($J){
 $g="$($J.work)\geo";if(!(Test-Path -LiteralPath $g)){return @()}
 $dirs=@(Get-ChildItem -LiteralPath $g -Directory)
 if($dirs.Count){@($dirs|%{Get-ChildItem -LiteralPath $_.FullName -File -Filter *.bin}|sort FullName)}
 else{@(Get-ChildItem -LiteralPath $g -File -Filter *.bin|sort FullName)}}
# Drop byte-identical duplicate .bin files with the same logical name (ignoring ~N suffix)
function Select-UniqueBins($Files){
 $out=New-Object Collections.Generic.List[object];$seen=@{}
 foreach($f in $Files){
  $key=(Get-LineName $f).ToLowerInvariant();$len=$f.Length;$dup=$false
  if($seen.ContainsKey($key)){
   $h=$null
   foreach($prev in $seen[$key]){
    if($prev.len -eq $len){
     if(!$h){$h=(Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash}
     if(!$prev.hash){$prev.hash=(Get-FileHash -LiteralPath $prev.file.FullName -Algorithm SHA256).Hash}
     if($h -eq $prev.hash){$dup=$true;Write-Host "SKIP duplicate $($f.FullName) (identical to $($prev.file.FullName))";break}}}
   if(!$dup){$seen[$key].Add(@{file=$f;len=$len;hash=$h})}
  }else{$l=New-Object Collections.Generic.List[object];$l.Add(@{file=$f;len=$len;hash=$null});$seen[$key]=$l}
  if(!$dup){$out.Add($f)}}
 return $out.ToArray()}
function Get-LineBins($J){Select-UniqueBins @(Get-GeoBins $J|?{$_.BaseName -match $J.line_regex})}
# Complete ASME B36.10M / ISO 6708 NPS & DN -> outside diameter (mm) lookup table
$script:DN_OD=@{
 6=10.3;8=13.7;10=17.1;15=21.3;20=26.7;25=33.4;32=42.2;40=48.3;50=60.3;65=73.0;80=88.9;90=101.6;
 100=114.3;125=141.3;150=168.3;200=219.1;250=273.0;300=323.8;350=355.6;400=406.4;450=457.2;500=508.0;
 550=558.8;600=609.6;650=660.4;700=711.2;750=762.0;800=812.8;850=863.6;900=914.4;950=965.2;1000=1016.0;
 1050=1066.8;1100=1117.6;1150=1168.4;1200=1219.2
}
$script:NPS_OD=@(
 @(0.125,10.3),@(0.25,13.7),@(0.375,17.1),@(0.5,21.3),@(0.75,26.7),@(1.0,33.4),@(1.25,42.2),@(1.5,48.3),
 @(2.0,60.3),@(2.5,73.0),@(3.0,88.9),@(3.5,101.6),@(4.0,114.3),@(5.0,141.3),@(6.0,168.3),@(8.0,219.1),
 @(10.0,273.0),@(12.0,323.8),@(14.0,355.6),@(16.0,406.4),@(18.0,457.2),@(20.0,508.0),@(22.0,558.8),
 @(24.0,609.6),@(26.0,660.4),@(28.0,711.2),@(30.0,762.0),@(32.0,812.8),@(34.0,863.6),@(36.0,914.4),
 @(38.0,965.2),@(40.0,1016.0),@(42.0,1066.8),@(44.0,1117.6),@(46.0,1168.4),@(48.0,1219.2)
)
function Get-PipeOdMm([string]$SizeText){
 if([string]::IsNullOrWhiteSpace($SizeText)){return $null}
 $s=$SizeText.Trim()
 # Metric DN (e.g. DN50, DN 150, dn100)
 $m=[regex]::Match($s,'(?i)^DN\s*(\d+)$')
 if($m.Success){
  $dn=[int]$m.Groups[1].Value
  if($script:DN_OD.ContainsKey($dn)){return [double]$script:DN_OD[$dn]}
  if($dn -gt 1200){return [math]::Round($dn*1.016,1)}
  return $null
 }
 # Explicit millimetre OD/NB (e.g. 60.3mm, 150mm)
 $m=[regex]::Match($s,'(?i)^(\d+(?:\.\d+)?)\s*mm$')
 if($m.Success){
  $v=[double]$m.Groups[1].Value
  $iv=[int][math]::Round($v)
  if([math]::Abs($v-$iv) -lt 1e-6 -and $script:DN_OD.ContainsKey($iv)){return [double]$script:DN_OD[$iv]}
  return $v
 }
 # Imperial NPS (e.g. 2", 1-1/2", 2IN, 2INCH, 1.5")
 $m=[regex]::Match($s,'(?i)^(\d+(?:[ \-]\d+/\d+|/\d+|\.\d+)?)\s*(?:"|IN(?:CH)?)$')
 if($m.Success){
  $v=$m.Groups[1].Value.Trim();$nps=0.0
  if($v.Contains('/')){
   $w=[regex]::Match($v,'^(?:(\d+)[ \-])?(\d+)/(\d+)$')
   if(!$w.Success){return $null}
   $z=if($w.Groups[1].Success){[double]$w.Groups[1].Value}else{0.0}
   $nps=$z+[double]$w.Groups[2].Value/[double]$w.Groups[3].Value
  }else{$nps=[double]$v}
  foreach($row in $script:NPS_OD){if([math]::Abs($row[0]-$nps) -lt 0.01){return [double]$row[1]}}
  if($nps -ge 14){return [math]::Round($nps*25.4,1)}
  return $null
 }
 return $null
}
function Test-PipeSizePrefix([string]$PathText){
 if([string]::IsNullOrWhiteSpace($PathText)){return $false}
 return ($PathText -match '(?i)^(?:DN\s*\d+|\d+(?:\.\d+)?\s*MM|[\d./\- ]+"|[\d./\- ]+\s*IN(?:CH)?)-')
}
$script:U8=New-Object Text.UTF8Encoding $false
