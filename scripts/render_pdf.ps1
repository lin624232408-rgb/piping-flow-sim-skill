param([Parameter(Mandatory)][string]$ListFile,[Parameter(Mandatory)][string]$Out)
# list lines: id|width|pages(1,2 or *)|split(1 or 4)|path
$ErrorActionPreference='Stop'
$ListFile=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ListFile)
$Out=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
$listBase=Split-Path -LiteralPath $ListFile
Add-Type -A System.Runtime.WindowsRuntime,System.Drawing
[void][Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime];[void][Windows.Data.Pdf.PdfPageRenderOptions,Windows.Data.Pdf,ContentType=WindowsRuntime]
[void][Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime];[void][Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
$at=[System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1}
$g=$at|?{$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|select -First 1
$a0=$at|?{$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'}|select -First 1
function Wait-Op($o,$t){$k=$g.MakeGenericMethod($t).Invoke($null,@($o));if(!$k.Wait(20000)){throw 'WinRT operation timed out'};$k.Result}
[void](New-Item -ItemType Directory -Force $Out)
$fail=0
foreach($ln in [IO.File]::ReadAllLines($ListFile,[Text.Encoding]::UTF8)){
 if(-not $ln.Trim()){continue}
 $id,$w,$pg,$sp,$src=$ln.Split('|',5)
 $d=$null
 try{
  $s0=$src.Trim()
  $srcFull=if([IO.Path]::IsPathRooted($s0)){$s0}else{[IO.Path]::GetFullPath((Join-Path $listBase $s0))}
  if(!(Test-Path -LiteralPath $srcFull)){throw "PDF not found: $srcFull"}
  $f=Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($srcFull)) ([Windows.Storage.StorageFile])
  $d=Wait-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($f)) ([Windows.Data.Pdf.PdfDocument])
  $n=$d.PageCount
  $list=if($pg -eq '*'){1..$n}else{$pg.Split(',')|%{[int]$_}|?{$_ -le $n}}
  foreach($i in $list){
   $p=$null;$s=$null;$st=$null;$o=$null
   try{
    $p=$d.GetPage($i-1);$op=New-Object Windows.Data.Pdf.PdfPageRenderOptions;$op.DestinationWidth=[uint32]$w
    $s=New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    $rt=$a0.Invoke($null,@($p.RenderToStreamAsync($s,$op)));if(!$rt.Wait(30000)){throw "page $i render timed out"}
    $st=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($s.GetInputStreamAt(0))
    $png="$Out\${id}_p$i.png";$o=[IO.File]::Create($png);$st.CopyTo($o)
   }finally{if($o){$o.Dispose()};if($st){$st.Dispose()};if($s){$s.Dispose()};if($p){$p.Dispose()}}
   if($sp -eq '4'){
    $b=New-Object Drawing.Bitmap $png
    try{$hw=[int]($b.Width/2);$hh=[int]($b.Height/2)
     0..3|%{$r=New-Object Drawing.Rectangle (($_%2)*$hw),([math]::Floor($_/2)*$hh),$hw,$hh;$c=$b.Clone($r,$b.PixelFormat);try{$c.Save("$Out\${id}_p${i}_q$_.png")}finally{$c.Dispose()}}}
    finally{$b.Dispose()}}
  }
  "$id ok pages=$n rendered=$(@($list).Count)"
 }catch{$fail++;"$id FAIL $($_.Exception.Message)"}finally{if($d -and ($d -is [IDisposable])){$d.Dispose()}}
}
if($fail){exit 1}
