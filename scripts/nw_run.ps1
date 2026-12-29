# Opens the job's model in a separate Navisworks instance, runs NwSim read-only, closes that instance.
#   -Mode find -Tokens 'SKID-1','TK-A'             -> work\find.txt
#   -Mode tree -Path 'AllUnits','Unit01.nwd' -Depth 3 -> work\tree.txt
#   -Mode dump [-Only name1,name2]                 -> work\geo\<id>\*.bin, work\geo.log
param([Parameter(Mandatory)][string]$Job,[Parameter(Mandatory)][ValidateSet('find','tree','dump')][string]$Mode,[string[]]$Tokens=@(),[string[]]$Path=@(),[int]$Depth=2,[string[]]$Only=@())
. "$PSScriptRoot\common.ps1"; $J=Read-Job $Job; $W=$J.work
# Support comma-separated strings passed via `powershell -File` as well as PowerShell arrays
$Tokens=@($Tokens|%{$_ -split ','}|%{$_.Trim()}|?{$_})
$Path=@($Path|%{$_ -split ','}|%{$_.Trim()}|?{$_})
$Only=@($Only|%{$_ -split ','}|%{$_.Trim()}|?{$_})
$log="$W\run.log"; function Write-Log($t){[IO.File]::AppendAllText($log,"$(Get-Date -f HH:mm:ss) $t`r`n");$t}
$nd=$null
if($J.navisworks_dir){$nd=$J.navisworks_dir}
elseif($env:NAVISWORKS_DIR){$nd=$env:NAVISWORKS_DIR}
else{$cand=Get-ChildItem 'C:\Program Files\Autodesk' -Directory -Filter 'Navisworks Manage *' -ErrorAction SilentlyContinue|sort Name -Desc|select -First 1;if($cand){$nd=$cand.FullName}}
if(!$nd -or !(Test-Path -LiteralPath "$nd\Autodesk.Navisworks.Automation.dll")){
 throw "Navisworks Manage not found (checked job.json 'navisworks_dir', env NAVISWORKS_DIR, and 'C:\Program Files\Autodesk\Navisworks Manage *'). Set `$env:NAVISWORKS_DIR or job.json navisworks_dir if installed elsewhere; note that 2D simulation (-Only2D) and CSV 3D (import_csv.ps1) do not require Navisworks."
}
if(!(Test-Path -LiteralPath $J.model)){throw "model not found: $($J.model)"}
$mf=Get-Item -LiteralPath $J.model
$curMeta=[ordered]@{origin=@($J.origin|%{[double]$_});model=$mf.FullName;mtime=$mf.LastWriteTimeUtc.ToString('o');size=$mf.Length}
$metaFile="$W\geo\meta.json"
if($Mode -eq 'dump' -and $Only.Count){
 $ids=@($J.dump|%{$_.id})
 foreach($oId in $Only){if($ids -notcontains $oId){throw "dump -Only: unknown id '$oId' (valid: $($ids -join ', '))"}}
 if(!(Test-Path -LiteralPath $metaFile)){throw 'dump -Only: work\geo\meta.json not found - run a full dump first'}
 $old=[IO.File]::ReadAllText($metaFile)|ConvertFrom-Json
 $sameOrg=(@($old.origin).Count -eq 3) -and ($old.origin[0] -eq $curMeta.origin[0]) -and ($old.origin[1] -eq $curMeta.origin[1]) -and ($old.origin[2] -eq $curMeta.origin[2])
 if(!$sameOrg -or $old.model -ne $curMeta.model -or $old.mtime -ne $curMeta.mtime -or $old.size -ne $curMeta.size){
  throw 'dump -Only: origin or model changed since last full dump - run a full dump instead'}}
$dll="$W\NwSim.dll";$cs="$PSScriptRoot\NwSim.cs"
if(!(Test-Path -LiteralPath $dll) -or (Get-Item -LiteralPath $dll).LastWriteTime -lt (Get-Item -LiteralPath $cs).LastWriteTime){
 $o=& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:library /platform:x64 "/out:$dll" "/r:$nd\Autodesk.Navisworks.Api.dll" "/r:$nd\Autodesk.Navisworks.ComApi.dll" "/r:$nd\Autodesk.Navisworks.Interop.ComApi.dll" $cs
 if($LASTEXITCODE){throw "compile failed: $($o -join ' ')"}}
# FreePhysicalMemory is in KiB; dividing by 1mb (1048576) yields GiB
$free={(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1mb}
if((& $free) -lt 4.5){Write-Log 'STOP low memory: a 1 GB nwd needs about 4.5 GB free';exit 1}
$env:PATH="$nd;$env:PATH";$before=@(Get-Process Roamer -ErrorAction SilentlyContinue|% Id);$app=$null;$exitCode=0;$errs=New-Object Collections.Generic.List[string]
try{
 Add-Type -Path "$nd\Autodesk.Navisworks.Automation.dll";$app=New-Object Autodesk.Navisworks.Api.Automation.NavisworksApplication
 # poll up to 12 s for a dedicated instance; never drive a window the user has open
 $new=@();for($wait=0;$wait -lt 24;$wait++){Start-Sleep -Milliseconds 500;$new=@(Get-Process Roamer -ErrorAction SilentlyContinue|?{$before -notcontains $_.Id});if($new.Count -ge 1){break}}
 if($new.Count -ne 1){throw "STOP no separate instance (found $($new.Count))"}
 Write-Log "instance $($new[0].Id)";$app.DisableProgress();$app.OpenFile($J.model);$app.AddPluginAssembly($dll);Write-Log 'opened'
 if($Mode -eq 'find'){$r=$app.ExecuteAddInPlugin('NwSim.PFSIM',[string[]]@('find',"$W\find.txt",($Tokens -join '||')));Write-Log "find $r";if($r -ne 0){$errs.Add("find rc=$r")}}
 elseif($Mode -eq 'tree'){$r=$app.ExecuteAddInPlugin('NwSim.PFSIM',[string[]]@('tree',"$W\tree.txt",($Path -join '||'),"$Depth"));Write-Log "tree $r";if($r -ne 0){$errs.Add("tree rc=$r")}}
 else{[void](New-Item -ItemType Directory -Force "$W\geo");$tmpRoot="$W\geo_tmp";[void](New-Item -ItemType Directory -Force $tmpRoot)
  if(!$Only.Count){[IO.File]::WriteAllText("$W\geo.log","=== full dump $(Get-Date -f 'yyyy-MM-dd HH:mm:ss') ===`r`n",$U8)}
  else{[IO.File]::AppendAllText("$W\geo.log","=== dump -Only $($Only -join ',') $(Get-Date -f 'yyyy-MM-dd HH:mm:ss') ===`r`n",$U8)}
  foreach($d in $J.dump){if($Only.Count -and $Only -notcontains $d.id){continue}
   if((& $free) -lt 1.5){Write-Log 'STOP low memory';$errs.Add("dump $($d.id): low memory");break}
   $td="$tmpRoot\$($d.id)";if(Test-Path -LiteralPath $td){Remove-Item -LiteralPath $td -Recurse -Force}
   [void](New-Item -ItemType Directory -Force $td)
   $s=if($d.seconds){$d.seconds}else{150}
   $r=$app.ExecuteAddInPlugin('NwSim.PFSIM',[string[]]@('dump',"$W\geo.log",$td,($J.origin -join ','),(@($d.path) -join '||'),$d.match,"$($d.name)","$($d.prefix)","$s"))
   Write-Log "dump $($d.id) rc=$r"
   if($r -eq 0){
    $dst="$W\geo\$($d.id)";if(Test-Path -LiteralPath $dst){Remove-Item -LiteralPath $dst -Recurse -Force}
    Move-Item -LiteralPath $td -Destination $dst
   }else{$errs.Add("dump $($d.id) rc=$r (see work\geo.log; old data kept)")}}
  if(!$Only.Count -and $errs.Count -eq 0){
   $valid=@($J.dump|%{$_.id})
   foreach($sub in Get-ChildItem -LiteralPath "$W\geo" -Directory){if($valid -notcontains $sub.Name){Remove-Item -LiteralPath $sub.FullName -Recurse -Force}}
   foreach($flat in Get-ChildItem -LiteralPath "$W\geo" -File -Filter *.bin){Remove-Item -LiteralPath $flat.FullName -Force}
   [IO.File]::WriteAllText($metaFile,($curMeta|ConvertTo-Json -Depth 3),$U8)}
  if((Test-Path -LiteralPath $tmpRoot) -and @(Get-ChildItem -LiteralPath $tmpRoot).Count -eq 0){Remove-Item -LiteralPath $tmpRoot -Force}}
}catch{Write-Log "ERR $($_.Exception.Message)";$exitCode=1}finally{if($app){$app.Dispose()};Write-Log 'closed'}
if($errs.Count){Write-Log ("FAILED: "+($errs -join '; '));$exitCode=1}
if($exitCode -ne 0){exit $exitCode}
