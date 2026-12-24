# Rough intelligibility check with the recognisers that ship with Windows. Reads a JSON file or stdin: [{id, text, wav (base64, 16 kHz mono) | file}].
# Prints JSON: free dictation, plus which of the given lines it hears when it may choose between all of them, and how sure it is.
param([string]$Jobs = '', [string]$Dir = '', [string]$Engine = 'desk', [switch]$PickOnly)
Add-Type -AssemblyName System.Speech
$raw = if ($Jobs) { [IO.File]::ReadAllText($Jobs) } else { [Console]::In.ReadToEnd() }
$list = $raw | ConvertFrom-Json
function New-Engine {
  if ($Engine -eq 'dnn') {
    $bf = [Reflection.BindingFlags]'NonPublic,Public,Static'; $asm = [System.Speech.Recognition.SpeechRecognitionEngine].Assembly; $ot = $asm.GetType('System.Speech.Internal.ObjectTokens.ObjectToken')
    $open = $ot.GetMethods($bf) | Where-Object { $_.Name -eq 'Open' -and $_.GetParameters().Count -eq 3 } | Select-Object -First 1
    $tok = $open.Invoke($null, @($null, 'HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Recognizers\Tokens\MS-1033-110-WINMO-DNN', $false))
    $ri = ([System.Speech.Recognition.RecognizerInfo].GetMethods($bf) | Where-Object { $_.Name -eq 'Create' } | Select-Object -First 1).Invoke($null, [object[]]@(,$tok)); return New-Object System.Speech.Recognition.SpeechRecognitionEngine($ri)
  }
  return New-Object System.Speech.Recognition.SpeechRecognitionEngine((New-Object System.Globalization.CultureInfo 'en-US'))
}
$e = New-Engine
$e.InitialSilenceTimeout = [TimeSpan]::FromSeconds(6); $e.EndSilenceTimeout = [TimeSpan]::FromSeconds(1.2); $e.BabbleTimeout = [TimeSpan]::FromSeconds(0)
$c = New-Object System.Speech.Recognition.Choices; $seen = @{}; foreach ($j in $list) { $t = (($j.text -replace "[^A-Za-z0-9' ]", ' ') -replace '\s+', ' ').Trim(); if ($t -and -not $seen[$t]) { $seen[$t] = 1; $c.Add($t) } }
$gb = New-Object System.Speech.Recognition.GrammarBuilder($c); $gb.Culture = New-Object System.Globalization.CultureInfo 'en-US'; $g = New-Object System.Speech.Recognition.Grammar($gb); $d = New-Object System.Speech.Recognition.DictationGrammar
$res = @(); if ($PickOnly) { $e.UnloadAllGrammars(); $e.LoadGrammar($g); try { $e.UpdateRecognizerSetting('CFGConfidenceRejectionThreshold', 3) } catch {} }
foreach ($j in $list) {
  $b = if ($j.wav) { [Convert]::FromBase64String($j.wav) } else { [IO.File]::ReadAllBytes((Join-Path $Dir "$($j.id).wav")) }; $free = ''; $pick = ''; $conf = 0; $err = ''
  if (-not $PickOnly) { try { $e.UnloadAllGrammars(); $e.LoadGrammar($d); $e.SetInputToWaveStream((New-Object IO.MemoryStream(, $b))); for ($k = 0; $k -lt 6; $k++) { $r = $e.Recognize(); if ($r) { $free += ' ' + $r.Text } else { if ($k -gt 0) { break } } } } catch { if ($_.Exception.Message -notmatch "No audio input") { $err = $_.Exception.Message } } }
  try { if (-not $PickOnly) { $e.UnloadAllGrammars(); $e.LoadGrammar($g) }; $e.SetInputToWaveStream((New-Object IO.MemoryStream(, $b))); $r = $e.Recognize(); if ($r) { $pick = $r.Text; $conf = [math]::Round($r.Confidence, 2) } } catch { $err += ' / ' + $_.Exception.Message }
  $res += [pscustomobject]@{ id = $j.id; text = $j.text; free = $free.Trim(); pick = $pick; conf = $conf; err = $err }
}
ConvertTo-Json -InputObject @($res) -Compress
