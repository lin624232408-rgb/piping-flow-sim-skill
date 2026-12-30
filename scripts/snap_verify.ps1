# Optional pre-delivery visual verification via headless Edge/Chrome CDP (default 1440x900).
# Captures close-up PNG screenshots of 3D views (e.g. equipment flanges, PSV, bypass, multi-unit headers) or 2D pages,
# checks window.V3.st().ready & err === null, and writes report.json.
# Pass -Optional to exit 0 with skipped=true when Edge/Chrome is unavailable (e.g. headless CI without a browser).
param(
 [Parameter(Mandatory)][string]$Html,
 [string]$OutDir='',
 [string]$Views='',
 [int]$Case=0,
 [double]$Seek=5.0,
 [int]$Width=1440,
 [int]$Height=900,
 [string]$Browser='',
 [int]$TimeoutSec=25,
 [switch]$Optional
)
$ErrorActionPreference='Stop'
$U8=New-Object Text.UTF8Encoding $false
$htmlPath=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Html)
if(!(Test-Path -LiteralPath $htmlPath -PathType Leaf)){throw "HTML file not found: $htmlPath"}
if([string]::IsNullOrWhiteSpace($OutDir)){
 $OutDir=Join-Path (Split-Path -Parent $htmlPath) 'snap_verify'
}else{
 $OutDir=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutDir)
}

function Find-Browser([string]$explicit){
 if(![string]::IsNullOrWhiteSpace($explicit)){
  $p=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($explicit)
  if(Test-Path -LiteralPath $p -PathType Leaf){return $p}
  throw "Specified browser not found: $p"
 }
 $cands=@(
  'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
  'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
  (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe'),
  'C:\Program Files\Google\Chrome\Application\chrome.exe',
  'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
  (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
 )
 foreach($c in $cands){if($c -and (Test-Path -LiteralPath $c -PathType Leaf)){return $c}}
 foreach($cmd in @('msedge','chrome')){
  $gc=Get-Command $cmd -ErrorAction SilentlyContinue
  if($gc -and $gc.Source -and (Test-Path -LiteralPath $gc.Source -PathType Leaf)){return $gc.Source}
 }
 return $null
}

$exe=Find-Browser $Browser
if(!$exe){
 $skip=[ordered]@{ok=$true;available=$false;skipped=$true;reason='Edge/Chrome not found; fall back to manual window.V3 / window.SIM verification';html=$htmlPath;shots=@()}
 if($Optional){
  $skip|ConvertTo-Json -Depth 5
  exit 0
 }
 throw 'Edge/Chrome executable not found. Install Microsoft Edge/Chrome, pass -Browser <path>, or pass -Optional to skip.'
}

[void](New-Item -ItemType Directory -Force $OutDir)
$listener=New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback,0)
$listener.Start()
$port=([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
$listener.Stop()

$profileDir=Join-Path ([IO.Path]::GetTempPath()) ("pfs-cdp-" + [Guid]::NewGuid().ToString('N').Substring(0,10))
[void](New-Item -ItemType Directory -Force $profileDir)

$args=@(
 '--headless=new',
 "--remote-debugging-port=$port",
 "--window-size=$Width,$Height",
 "--user-data-dir=`"$profileDir`"",
 '--no-first-run',
 '--no-default-browser-check',
 '--disable-background-networking',
 '--disable-extensions',
 '--enable-unsafe-swiftshader',
 'about:blank'
)

$proc=$null
$ws=$null
$script:cdpId=0

function Send-Cdp([System.Net.WebSockets.ClientWebSocket]$socket,[string]$method,$paramsObj){
 $script:cdpId++
 $id=$script:cdpId
 $req=[ordered]@{id=$id;method=$method}
 if($null -ne $paramsObj){$req.params=$paramsObj}
 $json=($req|ConvertTo-Json -Compress -Depth 8)
 $bytes=[Text.Encoding]::UTF8.GetBytes($json)
 $seg=New-Object 'System.ArraySegment[byte]' (,$bytes)
 $cts=New-Object System.Threading.CancellationTokenSource ([TimeSpan]::FromSeconds($TimeoutSec))
 try{
  $ct=$cts.Token
  $socket.SendAsync($seg,[System.Net.WebSockets.WebSocketMessageType]::Text,$true,$ct).GetAwaiter().GetResult()|Out-Null

  $buf=New-Object byte[] 65536
  while($true){
   $ms=New-Object IO.MemoryStream
   do{
    $rseg=New-Object 'System.ArraySegment[byte]' (,$buf)
    $res=$socket.ReceiveAsync($rseg,$ct).GetAwaiter().GetResult()
    if($res.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close){throw 'CDP WebSocket closed unexpectedly'}
    $ms.Write($buf,0,$res.Count)
   }while(-not $res.EndOfMessage)
   $txt=[Text.Encoding]::UTF8.GetString($ms.ToArray())
   $msg=$txt|ConvertFrom-Json
   if($null -ne $msg.id -and [int]$msg.id -eq $id){
    if($null -ne $msg.error){throw "CDP $method failed: $($msg.error.message)"}
    return $msg.result
   }
  }
 }finally{
  $cts.Dispose()
 }
}

function Eval-Js([System.Net.WebSockets.ClientWebSocket]$socket,[string]$expr){
 $res=Send-Cdp $socket 'Runtime.evaluate' @{expression=$expr;returnByValue=$true;awaitPromise=$true}
 if($null -ne $res.exceptionDetails){
  $desc=if($res.exceptionDetails.exception -and $res.exceptionDetails.exception.description){$res.exceptionDetails.exception.description}else{$res.exceptionDetails.text}
  throw "Page JS exception: $desc"
 }
 return $res.result.value
}

try{
 $psi=New-Object System.Diagnostics.ProcessStartInfo
 $psi.FileName=$exe
 $psi.Arguments=($args -join ' ')
 $psi.UseShellExecute=$false
 $psi.CreateNoWindow=$true
 $proc=[System.Diagnostics.Process]::Start($psi)

 $wsUrl=$null
 $deadline=(Get-Date).AddSeconds($TimeoutSec)
 while((Get-Date) -lt $deadline){
  if($proc.HasExited){throw "Headless browser exited early (code $($proc.ExitCode))"}
  try{
   $targets=Invoke-RestMethod -Uri "http://127.0.0.1:$port/json/list" -TimeoutSec 2 -ErrorAction Stop
   foreach($t in @($targets)){
    if($t.type -eq 'page' -and $t.webSocketDebuggerUrl){$wsUrl=$t.webSocketDebuggerUrl;break}
   }
   if($wsUrl){break}
  }catch{}
  Start-Sleep -Milliseconds 150
 }
 if(!$wsUrl){throw "Timed out waiting for CDP endpoint on port $port"}

 $ws=New-Object System.Net.WebSockets.ClientWebSocket
 $connCts=New-Object System.Threading.CancellationTokenSource ([TimeSpan]::FromSeconds($TimeoutSec))
 try{$ws.ConnectAsync([Uri]$wsUrl,$connCts.Token).GetAwaiter().GetResult()|Out-Null}finally{$connCts.Dispose()}
 [void](Send-Cdp $ws 'Page.enable' @{})
 [void](Send-Cdp $ws 'Runtime.enable' @{})
 [void](Send-Cdp $ws 'Emulation.setDeviceMetricsOverride' @{width=$Width;height=$Height;deviceScaleFactor=1;mobile=$false})

 $fileUri=([Uri]$htmlPath).AbsoluteUri
 [void](Send-Cdp $ws 'Page.navigate' @{url=$fileUri})

 $pageKind=$null
 $readyOk=$false
 $readyDeadline=(Get-Date).AddSeconds($TimeoutSec)
 while((Get-Date) -lt $readyDeadline){
  $st=Eval-Js $ws '(function(){if(window.V3){var s=V3.st();return {kind:"3d",ready:!!s.ready,err:s.err,views:V3.views||["all"],geoMode:V3.geoMode,geoScale:V3.geoScale};}if(window.SIM){return {kind:"2d",ready:true,err:null,views:["page2d"]};}return {kind:null,ready:false};})()'
  if($st -and $st.kind){
   $pageKind=$st.kind
   if($st.err){throw "Page reported runtime error: $($st.err)"}
   if($st.ready){$readyOk=$true;break}
  }
  Start-Sleep -Milliseconds 200
 }
 if(!$readyOk){throw "Timed out waiting for page ready state ($htmlPath)"}

 $shots=New-Object 'System.Collections.Generic.List[object]'
 $inv=[Globalization.CultureInfo]::InvariantCulture
 $seekStr=$Seek.ToString('0.###',$inv)

 if($pageKind -eq '3d'){
  $availViews=@(Eval-Js $ws 'window.V3.views || ["all"]')
  $reqViews=if(![string]::IsNullOrWhiteSpace($Views)){@($Views.Split(',')|%{$_.Trim()}|?{$_})}else{$availViews}
  if($reqViews.Count -eq 0){$reqViews=@('all')}
  foreach($vk in $reqViews){
   $safeKey=($vk -replace '[^a-zA-Z0-9_\-]','_')
   $vkJson=ConvertTo-Json $vk -Compress
   $st2=Eval-Js $ws "new Promise(function(res){try{V3.go($Case);V3.seek($seekStr);V3.fly($vkJson);requestAnimationFrame(function(){requestAnimationFrame(function(){res(V3.st());});});}catch(e){res({err:String(e)});}})"
   if($st2 -and $st2.err){throw "View '$vk' render error: $($st2.err)"}
   $cap=Send-Cdp $ws 'Page.captureScreenshot' @{format='png'}
   $outPng=Join-Path $OutDir ("$safeKey.png")
   [IO.File]::WriteAllBytes($outPng,[Convert]::FromBase64String($cap.data))
   $shots.Add([ordered]@{view=$vk;file=$outPng;bytes=(Get-Item $outPng).Length;verdict=$st2.v;ready=$st2.ready})
  }
 }else{
  [void](Eval-Js $ws "new Promise(function(res){try{SIM.go($Case);SIM.seek($seekStr);}catch(e){}requestAnimationFrame(function(){requestAnimationFrame(function(){res(true);});});})")
  $cap=Send-Cdp $ws 'Page.captureScreenshot' @{format='png'}
  $outPng=Join-Path $OutDir 'page2d.png'
  [IO.File]::WriteAllBytes($outPng,[Convert]::FromBase64String($cap.data))
  $shots.Add([ordered]@{view='page2d';file=$outPng;bytes=(Get-Item $outPng).Length})
 }

 $rep=[ordered]@{
  ok=$true;
  available=$true;
  skipped=$false;
  kind=$pageKind;
  browser=$exe;
  viewport="${Width}x${Height}";
  html=$htmlPath;
  case_index=$Case;
  seek=$Seek;
  shots=$shots.ToArray()
 }
 $repJson=$rep|ConvertTo-Json -Depth 6
 [IO.File]::WriteAllText((Join-Path $OutDir 'report.json'),$repJson,$U8)
 $repJson
}finally{
 if($ws){try{$ws.Dispose()}catch{}}
 if($proc){
  try{if(!$proc.HasExited){$proc.Kill();$proc.WaitForExit(3000)|Out-Null}}catch{}
  try{$proc.Dispose()}catch{}
 }
 if(Test-Path -LiteralPath $profileDir){try{Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue}catch{}}
}
