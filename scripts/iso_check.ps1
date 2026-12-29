# Compares ISO coordinate callouts (E/N/EL) and pipe lengths with the dumped model. Writes work\isopts.txt and work\linetab.txt.
param([Parameter(Mandatory)][string]$Job)
. "$PSScriptRoot\common.ps1"; $J=Read-Job $Job; $W=$J.work
Add-Type -Path "$PSScriptRoot\GR.cs";Add-Type -Path "$PSScriptRoot\PdfText.cs"
$lineBins=@(Get-LineBins $J)
if($lineBins.Count -eq 0){throw "no line .bin files matched '$($J.line_regex)' in $W\geo"}
$tol=if($J.iso_tol){[double]$J.iso_tol}else{.03};$org=$J.origin
$cdiv=if($J.iso_coord_div){[double]$J.iso_coord_div}else{1000.0}
$num={param($t) $cl=$t -replace ',','';$sgn=if($cl -match '-'){ -1.0 }else{ 1.0 };$m=[regex]::Match($cl,'\d+(?:\.\d+)?');if(!$m.Success){throw "cannot parse coordinate number from '$t'"};$sgn*[double]$m.Value/$cdiv}
$fs=@()
if($J.iso_dir -and (Test-Path -LiteralPath $J.iso_dir)){$fs=@(Get-ChildItem -LiteralPath $J.iso_dir -Filter *.pdf)}
else{"NOTE: iso_dir not set or not found ($($J.iso_dir)) - writing linetab without ISO check"}
$pts=New-Object Collections.Generic.List[string];$tab=New-Object Collections.Generic.List[string];$miss=@();$pdfErr=New-Object Collections.Generic.List[string]
$rxE=if($J.iso_rx_e){$J.iso_rx_e}else{'^E ?\d{7}$'}
$rxN=if($J.iso_rx_n){$J.iso_rx_n}else{'^N ?\d{7}$'}
$rxZ=if($J.iso_rx_z){$J.iso_rx_z}else{'^EL ?[+\-] ?\d{6}$'}
$rxFileT=if($J.iso_file_regex){$J.iso_file_regex}else{'(?<![A-Z]){LINE}-'}
$rxCode=if($J.iso_code_regex){$J.iso_code_regex}else{'^[A-Z]+-\d+'}
$rxRev=if($J.iso_rev_regex){$J.iso_rev_regex}else{'^[A-Z]+-\d+-\d+_(\w+?)_'}
$rxSizeT=if($J.iso_size_regex){$J.iso_size_regex}else{'(?i)(DN\s*\d+|[\d.]+(?:\s*IN(?:CH)?|"))-{LINE}-(\w+)'}
$totGeo=0;$recGeo=0;$unrecGeo=New-Object Collections.Generic.List[string]
foreach($grp in $lineBins|group {Get-LineName $_}){
 $ln=$grp.Name;$esc=[regex]::Escape($ln);$rxFile=$rxFileT.Replace('{LINE}',$esc);$rxSize=$rxSizeT.Replace('{LINE}',$esc)
 $ff=@($fs|?{$_.Name -match $rxFile -and (!$J.iso_exclude -or $_.Name -notmatch $J.iso_exclude)}|sort Name)
 $allG=@($grp.Group|%{[GR]::Read($_.FullName)})
 $totGeo+=$allG.Count
 $geo=@($allG|?{Test-PipeSizePrefix $_.path})
 $recGeo+=$geo.Count
 foreach($ug in $allG){if(!(Test-PipeSizePrefix $ug.path) -and $ug.path -notmatch '(?i)\b(Support|Hanger|Shoe|Guide|Clamp|U-?Bolt|Spring|Trunnion|Anchor|SUP)\b'){if($unrecGeo.Count -lt 15 -and !$unrecGeo.Contains($ug.path)){$unrecGeo.Add($ug.path)}}}
 $mdl=0.0
 foreach($g in $geo|?{$_.path -match '\|Pipe\b'}){$mdl+=(@(0..2|%{$g.mx[$_]-$g.mn[$_]})|measure -Max).Maximum}
 if(!$ff){
  $binSz=''
  $srcGeo=@($geo|?{$_.path -match '\|Pipe\b'}); if(!$srcGeo.Count){$srcGeo=$geo}
  $szCounts=@{}
  foreach($g in $srcGeo){
   $ms=[regex]::Match($g.path,'(?i)^(DN\s*\d+|\d+(?:\.\d+)?\s*MM|[\d./\- ]+"|[\d./\- ]+\s*IN(?:CH)?)-')
   if($ms.Success){
    $rawSz=$ms.Groups[1].Value.Trim()
    if($rawSz -match '(?i)^DN\s*(\d+)$'){$rawSz='DN'+$Matches[1]}
    elseif($rawSz -match '(?i)^(\d+(?:\.\d+)?)\s*MM$'){$rawSz=$Matches[1]+'mm'}
    if(!$szCounts.ContainsKey($rawSz)){$szCounts[$rawSz]=0}
    $szCounts[$rawSz]++
   }
  }
  if($szCounts.Count){$binSz=($szCounts.GetEnumerator()|sort Value -Desc|select -First 1).Key}
  $miss+=$ln;$tab.Add("$ln`t`t`t$binSz`t`t0`t0`t$([math]::Round($mdl,1))`t0");continue
 }
 $np=0;$ok=0;$isoL=0.0
 foreach($f in $ff){
  $x=$null
  try{$x=@([PdfText]::Read($f.FullName))}catch{$pdfErr.Add("$ln`t$($f.Name)`t$($_.Exception.Message)");continue}
  $code=[regex]::Match($f.Name,$rxCode).Value;$found=New-Object Collections.Generic.List[object]
  # layout A: every callout row has its own position
  foreach($e in $x|?{$_.t -match $rxE}){$near=@($x|?{$_.pg -eq $e.pg -and [Math]::Abs($_.x-$e.x) -lt 2 -and $_.y -lt $e.y+55 -and $_.y -gt $e.y-28})
   $n=($near|?{$_.t -match $rxN -and $_.y -lt $e.y}|sort y -Desc|select -First 1).t;$z=($near|?{$_.t -match $rxZ -and $_.y -lt $e.y}|sort y -Desc|select -First 1).t
   if($n -and $z){$rf=@($near|?{$_.y -gt $e.y -and $_.y -lt $e.y+40}|sort y -Desc|%{$_.t}) -join ' ';$found.Add(@($rf,(& $num $e.t),(& $num $n),(& $num $z)))}}
  # layout B: E, N, EL are consecutive text runs whose own positions are not reliable
  if(!$found.Count){for($i=0;$i -lt $x.Count-2;$i++){if($x[$i].t -match $rxE -and $x[$i+1].t -match $rxN -and $x[$i+2].t -match $rxZ){$e=$x[$i];$rf=@($x|?{$_.pg -eq $e.pg -and [Math]::Abs($_.x-$e.x) -lt 3 -and $_.y -ge $e.y-1 -and $_.y -lt $e.y+40 -and $_.t -notmatch "$rxE|$rxN|$rxZ"}|%{$_.t}|select -Unique) -join ' ';$found.Add(@($rf,(& $num $e.t),(& $num $x[$i+1].t),(& $num $x[$i+2].t)))}}}
  $geoList=New-Object Collections.Generic.List[GI];foreach($g in $geo){$geoList.Add($g)}
  foreach($c in $found){$p=@(0..2|%{$c[$_+1]-$org[$_]});$b=[GR]::MinDist($geoList,$p[0],$p[1],$p[2]);$np++;if($b -le $tol){$ok++};$pts.Add("$ln`t$code`t$($c[0])`t$($c[1])`t$($c[2])`t$($c[3])`t$([math]::Round($b*1000))")}
  # pipe length in the bill of materials: separate runs first, then code and length glued together
  $L=0.0;foreach($p in $x|?{$_.t -match '^[\d.]+ M$'}){if($x|?{$_.pg -eq $p.pg -and [Math]::Abs($_.y-$p.y) -lt 2 -and $_.t -match '^PIPE,'}){$L+=[double]($p.t -replace ' M','')}}
  if($L -eq 0 -and $J.bom_glued){foreach($t in $x){foreach($r in $J.bom_glued){$m=[regex]::Match($t.t,$r);if($m.Success){$L+=[double]$m.Groups[1].Value;break}}}}
  $isoL+=$L}
 $nm=[regex]::Match($ff[0].Name,$rxSize);$rev=[regex]::Match($ff[0].Name,$rxRev).Groups[1].Value
 $tab.Add("$ln`t$([regex]::Match($ff[0].Name,$rxCode).Value)`t$rev`t$($nm.Groups[1].Value)`t$($nm.Groups[2].Value)`t$np`t$ok`t$([math]::Round($mdl,1))`t$([math]::Round($isoL,1))")}
[IO.File]::WriteAllLines("$W\isopts.txt",$pts);[IO.File]::WriteAllLines("$W\linetab.txt",$tab)
$bad=@($pts|?{[int]($_ -split "`t")[6] -gt $tol*1000})
$geoRate=if($totGeo -gt 0){[math]::Round(100.0*$recGeo/$totGeo,1)}else{100.0}
"lines $($tab.Count)  points $($pts.Count)  off $($bad.Count)  size_prefix_recognized $recGeo/$totGeo ($geoRate%)  no ISO: $($miss -join ' ')"
if($unrecGeo.Count){"WARN unrecognized size prefixes (sample):";$unrecGeo|%{"  - $_"}}
'no callout read: '+(@($tab|?{$q=$_ -split "`t";$q[1] -and $q[5] -eq '0'}|%{($_ -split "`t")[0]}) -join ' ')
'length differs > 0.3 m (line model ISO): '+(@($tab|?{$q=$_ -split "`t";$q[1] -and [math]::Abs([double]$q[7]-[double]$q[8]) -gt .3}|%{$q=$_ -split "`t";"$($q[0]) $($q[7]) $($q[8])"}) -join '; ')
if($pdfErr.Count){"PDF read errors ($($pdfErr.Count)):";$pdfErr}
$bad|select -First 15
