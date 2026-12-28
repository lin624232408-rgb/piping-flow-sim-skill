# Shared by every script. Paths in job.json may be absolute or relative to job.json.
$ErrorActionPreference='Stop'
function Read-Job([string]$File){
 $f=(Resolve-Path -LiteralPath $File).Path;$j=[IO.File]::ReadAllText($f)|ConvertFrom-Json;$base=Split-Path $f
 $full={param($p) if([IO.Path]::IsPathRooted($p)){$p}else{[IO.Path]::GetFullPath((Join-Path $base $p))}}
 if(!$j.work){$j|Add-Member work 'work' -Force}
 foreach($k in 'work','model','iso_dir','scene_dir'){if($j.$k){$j.$k=& $full $j.$k}}
 foreach($k in 'page3d','page2d'){if($j.$k){foreach($q in 'out','template'){if($j.$k.$q){$j.$k.$q=& $full $j.$k.$q}}}}
 if(@($j.origin).Count -ne 3){throw 'job.json: origin must be [E, N, EL] in metres'}
 [void](New-Item -ItemType Directory -Force $j.work);$j}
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
$script:U8=New-Object Text.UTF8Encoding $false
