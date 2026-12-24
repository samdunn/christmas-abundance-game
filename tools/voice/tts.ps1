# Renders lines with the voices that are built into Windows (OneCore), offline. Usage:
#   powershell -File tts.ps1 -Jobs jobs.json -Out folder
# jobs.json = [{ "id":"a1", "voice":"Mark", "ssml":"<speak ...>" }, ...]; writes a1.wav and words.json (word timings per id).
param([string]$Jobs, [string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$m = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Op($op, $type) { $t = $m.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait() | Out-Null; $t.Result }
$list = Get-Content -Raw -Encoding UTF8 $Jobs | ConvertFrom-Json
$voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$synth.Options.IncludeWordBoundaryMetadata = $true
try { $synth.Options.AppendedSilence = 'Min' } catch {}
$meta = @{}
foreach ($j in $list) {
  $v = $voices | Where-Object { $_.DisplayName -like "*$($j.voice)*" } | Select-Object -First 1
  if ($v) { $synth.Voice = $v }
  try {
    $s = Wait-Op ($synth.SynthesizeSsmlToStreamAsync($j.ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
    $r = New-Object Windows.Storage.Streams.DataReader($s.GetInputStreamAt(0))
    $null = Wait-Op ($r.LoadAsync([uint32]$s.Size)) ([uint32])
    $b = New-Object byte[] ([int]$s.Size); $r.ReadBytes($b)
    [IO.File]::WriteAllBytes((Join-Path $Out "$($j.id).wav"), $b)
    $w = @(); foreach ($tr in $s.TimedMetadataTracks) { foreach ($c in $tr.Cues) { $w += , @([math]::Round($c.StartTime.TotalSeconds, 4), $c.Text, $c.StartPositionInInput, $c.EndPositionInInput) } }
    $meta[$j.id] = $w; $r.Dispose(); $s.Dispose()
  } catch { Write-Output "FAILED $($j.id): $($_.Exception.Message)" }
}
$meta | ConvertTo-Json -Depth 6 -Compress | Out-File -Encoding utf8 (Join-Path $Out 'words.json')
Write-Output "rendered $($list.Count)"
