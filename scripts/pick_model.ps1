# Optional Windows file picker for selecting one or multiple Navisworks models (.nwd/.nwf/.nwc).
# Default workflow collects model path(s) in chat; use this script only when a GUI picker is requested.
# -MultiSelect allows selecting multiple model files; -SaveToJob writes 'model' (1 file) or 'models' (multiple).
param(
 [string]$InitialDir='',
 [string]$Title='Select Navisworks Model(s) (.nwd / .nwf / .nwc)',
 [string]$Job='',
 [switch]$MultiSelect,
 [switch]$SaveToJob,
 [switch]$NoDialog
)
$ErrorActionPreference='Stop'
if($SaveToJob -and [string]::IsNullOrWhiteSpace($Job)){
 throw 'pick_model.ps1: -SaveToJob requires -Job <job.json>'
}
$resolvedJob=''
if(![string]::IsNullOrWhiteSpace($Job)){
 if(!(Test-Path -LiteralPath $Job -PathType Leaf)){throw "pick_model.ps1: job file not found: $Job"}
 $resolvedJob=(Resolve-Path -LiteralPath $Job).Path
}
if($NoDialog -or ![Environment]::UserInteractive){
 throw "Interactive file picker disabled (-NoDialog or non-interactive session). Please provide one or more model file paths in chat (or set 'model' / 'models' in job.json)."
}
if([Threading.Thread]::CurrentThread.ApartmentState -ne 'STA'){
 $safeDir=$InitialDir
 if($safeDir -and $safeDir -notmatch '^[A-Za-z]:\\$'){$safeDir=$safeDir.TrimEnd('\','/')}
 elseif($safeDir -match '^([A-Za-z]:)\\$'){$safeDir=$Matches[1]+'/'}
 $argsList=@('-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',$PSCommandPath,'-Title',$Title)
 if($safeDir){$argsList+=@('-InitialDir',$safeDir)}
 if($resolvedJob){$argsList+=@('-Job',$resolvedJob)}
 if($MultiSelect){$argsList+='-MultiSelect'}
 if($SaveToJob){$argsList+='-SaveToJob'}
 $out=& powershell.exe @argsList
 $rc=$LASTEXITCODE
 if($out){$out}
 exit $rc
}
Add-Type -AssemblyName System.Windows.Forms
$owner=New-Object System.Windows.Forms.Form
$owner.TopMost=$true
$owner.StartPosition='CenterScreen'
$owner.Width=1;$owner.Height=1
$owner.ShowInTaskbar=$false
$dlg=New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title=$Title
$dlg.Filter='Navisworks Models (*.nwd;*.nwf;*.nwc)|*.nwd;*.nwf;*.nwc|All Files (*.*)|*.*'
$dlg.Multiselect=[bool]$MultiSelect
$dlg.RestoreDirectory=$true
if($InitialDir){
 $normDir=$InitialDir -replace '/','\'
 if(Test-Path -LiteralPath $normDir -PathType Container){$dlg.InitialDirectory=$normDir}
}
$res=$dlg.ShowDialog($owner)
$owner.Dispose()
$picked=@()
if($res -eq [System.Windows.Forms.DialogResult]::OK){
 if($MultiSelect -and $dlg.FileNames -and $dlg.FileNames.Length -gt 0){$picked=@($dlg.FileNames)}
 elseif(![string]::IsNullOrWhiteSpace($dlg.FileName)){$picked=@($dlg.FileName)}
}
if($picked.Count -eq 0){
 [Console]::Error.WriteLine('CANCELLED: no model file selected. Provide one or more model paths in chat or re-run scripts\pick_model.ps1.')
 exit 2
}
if($SaveToJob -and $resolvedJob){
 $obj=[IO.File]::ReadAllText($resolvedJob)|ConvertFrom-Json
 if($picked.Count -eq 1){
  $obj|Add-Member -NotePropertyName model -NotePropertyValue $picked[0] -Force
  if($obj.PSObject.Properties['models']){$obj.PSObject.Properties.Remove('models')}
 }else{
  $obj|Add-Member -NotePropertyName model -NotePropertyValue '' -Force
  $obj|Add-Member -NotePropertyName models -NotePropertyValue $picked -Force
 }
 $u8=New-Object Text.UTF8Encoding $false
 [IO.File]::WriteAllText($resolvedJob,($obj|ConvertTo-Json -Depth 10),$u8)
}
foreach($p in $picked){Write-Output $p}
exit 0
