# Detects local Navisworks Manage installation, live Navisworks windows, and nwd-mcp availability.
# Strictly read-only (never creates work/ or modifies job.json); outputs structured JSON.
param([string]$Job='')
$ErrorActionPreference='Stop'

$jObj=$null;$jobBase=''
if(![string]::IsNullOrWhiteSpace($Job)){
 if(!(Test-Path -LiteralPath $Job -PathType Leaf)){throw "detect_nwd_env.ps1: job file not found: $Job"}
 $jf=(Resolve-Path -LiteralPath $Job).Path
 $jobBase=Split-Path $jf
 $jObj=[IO.File]::ReadAllText($jf)|ConvertFrom-Json
}

function Resolve-JobPath([string]$p,[string]$base){
 if([string]::IsNullOrWhiteSpace($p)){return ''}
 $t=$p.Trim()
 if($t -match '^[A-Za-z]:(?![\\/])'){throw "job.json: drive-relative path is not allowed: '$t'"}
 if([IO.Path]::IsPathRooted($t)){return $t}
 return [IO.Path]::GetFullPath((Join-Path $base $t))
}

# 1. Resolve Navisworks Manage installation
$nwDir=''
if($jObj -and $jObj.PSObject.Properties['navisworks_dir'] -and ![string]::IsNullOrWhiteSpace([string]$jObj.navisworks_dir)){
 $nwDir=Resolve-JobPath ([string]$jObj.navisworks_dir) $jobBase
}elseif(![string]::IsNullOrWhiteSpace($env:NAVISWORKS_DIR)){
 $nwDir=$env:NAVISWORKS_DIR.Trim()
}else{
 $cand=Get-ChildItem 'C:\Program Files\Autodesk' -Directory -Filter 'Navisworks Manage *' -ErrorAction SilentlyContinue|sort Name -Desc|select -First 1
 if($cand){$nwDir=$cand.FullName}
}
$nwOk=(![string]::IsNullOrWhiteSpace($nwDir)) -and (Test-Path -LiteralPath "$nwDir\Autodesk.Navisworks.Automation.dll" -PathType Leaf)

# 2. Check running Navisworks (Roamer.exe) windows
$running=@(Get-Process Roamer -ErrorAction SilentlyContinue|%{
 [ordered]@{pid=$_.Id;window_title=$_.MainWindowTitle;has_window=![string]::IsNullOrWhiteSpace($_.MainWindowTitle)}
})

# 3. Detect nwd-mcp components separately: server binary, Navisworks plugin, and MCP client config
$evidence=New-Object Collections.Generic.List[string]
$serverFound=$false;$pluginFound=$false;$clientConfigured=$false

# 3a. Official server binary path & PATH commands
$officialSrv=Join-Path $env:LOCALAPPDATA 'Bimwright\nwd-mcp\server\current\nwd-mcp.exe'
if(Test-Path -LiteralPath $officialSrv -PathType Leaf){$serverFound=$true;$evidence.Add("server:$officialSrv")}
foreach($cmdName in 'nwd-mcp','nwd-mcp.exe','bimwright-nwd-mcp'){
 $cmd=Get-Command $cmdName -ErrorAction SilentlyContinue
 if($cmd){$serverFound=$true;$evidence.Add("command:$($cmd.Source)")}
}

# 3b. Navisworks plugin bundles specifically for nwd-mcp / Bimwright.Nwd (avoid matching rvt-mcp/dwg-mcp)
$pluginRoots=@('C:\ProgramData\Autodesk\ApplicationPlugins',"$env:APPDATA\Autodesk\ApplicationPlugins")
if($nwOk){$pluginRoots+="$nwDir\Plugins"}
foreach($pr in $pluginRoots){
 if(Test-Path -LiteralPath $pr -PathType Container){
  Get-ChildItem -LiteralPath $pr -ErrorAction SilentlyContinue|?{$_.Name -match '(?i)(^nwd[-_ ]?mcp|bimwright\.nwd)'}|%{
   $pluginFound=$true;$evidence.Add("plugin:$($_.FullName)")
  }
 }
}

# 3c. Structured MCP client config inspection (mcpServers / projects.*.mcpServers only — never full-file path match)
$configWarnings=New-Object Collections.Generic.List[string]
function Test-ServerMap($srvObj){
 if($null -eq $srvObj){return $false}
 foreach($prop in $srvObj.PSObject.Properties){
  if($prop.Name -match '(?i)nwd[-_ ]?mcp'){return $true}
  $v=$prop.Value
  if($v){
   $cmdStr=if($v.PSObject.Properties['command']){[string]$v.command}else{''}
   $argsStr=if($v.PSObject.Properties['args']){(@($v.args) -join ' ')}else{''}
   if("$cmdStr $argsStr" -match '(?i)nwd[-_ ]?mcp'){return $true}
  }
 }
 return $false
}
function Test-McpJsonConfig([string]$filePath){
 if(!(Test-Path -LiteralPath $filePath -PathType Leaf)){return $false}
 $raw=[IO.File]::ReadAllText($filePath)
 try{
  $cfg=$raw|ConvertFrom-Json
  if($cfg -and $cfg.PSObject.Properties['mcpServers'] -and (Test-ServerMap $cfg.mcpServers)){return $true}
  if($cfg -and $cfg.PSObject.Properties['mcp'] -and $cfg.mcp -and $cfg.mcp.PSObject.Properties['servers'] -and (Test-ServerMap $cfg.mcp.servers)){return $true}
  if($cfg -and $cfg.PSObject.Properties['projects'] -and $cfg.projects){
   foreach($pp in $cfg.projects.PSObject.Properties){
    if($pp.Value -and $pp.Value.PSObject.Properties['mcpServers'] -and (Test-ServerMap $pp.Value.mcpServers)){return $true}
   }
  }
  return $false
 }catch{
  # PS 5.1 ConvertFrom-Json rejects case-insensitive duplicate keys (e.g. D:/Work + d:/work); fall back to scoped mcpServers block scan
  $configWarnings.Add("json_parse_fallback:$filePath ($($_.Exception.Message))")
  foreach($m in [regex]::Matches($raw,'"mcpServers"\s*:\s*\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}')){
   if($m.Value -match '(?i)nwd[-_ ]?mcp'){return $true}
  }
  return $false
 }
}
$jsonConfigs=@(
 "$env:USERPROFILE\.claude.json",
 "$env:USERPROFILE\.claude\settings.json",
 "$env:USERPROFILE\.claude\mcp.json",
 "$env:APPDATA\Claude\claude_desktop_config.json",
 "$env:USERPROFILE\.cursor\mcp.json",
 "$env:USERPROFILE\.gemini\antigravity\mcp_config.json"
)
foreach($cf in $jsonConfigs){
 if(Test-McpJsonConfig $cf){$clientConfigured=$true;$evidence.Add("config:$cf")}
}
$codexToml="$env:USERPROFILE\.codex\config.toml"
if(Test-Path -LiteralPath $codexToml -PathType Leaf){
 try{
  $toml=[IO.File]::ReadAllText($codexToml)
  if($toml -match '(?im)^\s*\[mcp_servers\.[^\]]*nwd[-_ ]?mcp[^\]]*\]'){$clientConfigured=$true;$evidence.Add("config:$codexToml")}
 }catch{}
}

$nwdMcpInstalled=($pluginFound -and ($serverFound -or $clientConfigured))
$nwdMcpPartial=(($pluginFound -or $serverFound -or $clientConfigured) -and !$nwdMcpInstalled)

$modelList=New-Object Collections.Generic.List[string]
$modelSeen=New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
if($jObj -and $jObj.PSObject.Properties['model']){
 $mp=Resolve-JobPath ([string]$jObj.model) $jobBase
 if(![string]::IsNullOrWhiteSpace($mp) -and $modelSeen.Add($mp)){$modelList.Add($mp)}
}
if($jObj -and $jObj.PSObject.Properties['models'] -and $null -ne $jObj.models){
 foreach($m in @($jObj.models)){
  $mp=Resolve-JobPath ([string]$m) $jobBase
  if(![string]::IsNullOrWhiteSpace($mp) -and $modelSeen.Add($mp)){$modelList.Add($mp)}
 }
}
$modelPaths=$modelList.ToArray()
$missingModels=@($modelPaths|?{!(Test-Path -LiteralPath $_ -PathType Leaf)})
$modelConfigured=($modelPaths.Count -gt 0)
$firstModel=if($modelConfigured){$modelPaths[0]}else{''}
$allModelsExist=$modelConfigured -and ($missingModels.Count -eq 0)

$res=[ordered]@{
 navisworks_installed=$nwOk
 navisworks_dir=$nwDir
 running_navisworks=$running
 running_window_count=@($running|?{$_.has_window}).Count
 nwd_mcp_installed=$nwdMcpInstalled
 nwd_mcp_partial=$nwdMcpPartial
 plugin_found=$pluginFound
 server_found=$serverFound
 client_configured=$clientConfigured
 nwd_mcp_install_url='https://github.com/bimwright/nwd-mcp'
 nwd_mcp_evidence=$evidence.ToArray()
 config_warnings=$configWarnings.ToArray()
 model_configured=$modelConfigured
 model_count=$modelPaths.Count
 model_path=$firstModel
 model_paths=$modelPaths
 missing_models=$missingModels
 model_exists=$allModelsExist
 all_models_exist=$allModelsExist
}
$res|ConvertTo-Json -Depth 4
