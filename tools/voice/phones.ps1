# How is a line pronounced? Windows' speech engine names the sounds of every word (numbers of the SAPI phone set, no stress marks, no sound is made or kept).
#   powershell -File phones.ps1 -In texts.json -Out phones.json     ["text", ...] -> [[[position, length, [phones]], ...], ...]
param([string]$In, [string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Speech -TypeDefinition @'
using System; using System.Collections.Generic; using System.Linq; using System.Speech.Synthesis; using System.Text; using System.Threading;
public static class Phones {
  class E { public long T; public int K, A, B, N; public string P; }
  public static string Run(string[] texts) {
    var all = new StringBuilder("["); var L = new List<E>(); int n = 0;
    using (var s = new SpeechSynthesizer()) { s.SetOutputToNull(); s.Rate = 10; var done = new ManualResetEvent(false);
      s.SpeakProgress += (o, e) => { lock (L) L.Add(new E { T = e.AudioPosition.Ticks, K = 0, A = e.CharacterPosition, B = e.CharacterCount, N = n++ }); };
      s.PhonemeReached += (o, e) => { lock (L) L.Add(new E { T = e.AudioPosition.Ticks, K = 1, P = e.Phoneme, N = n++ }); };
      s.SpeakCompleted += (o, e) => done.Set();
      for (int i = 0; i < texts.Length; i++) {
        lock (L) L.Clear(); done.Reset(); s.SpeakAsync(texts[i]); done.WaitOne(20000); var W = new List<string>(); string w = null; var p = new List<string>();
        lock (L) foreach (var e in L.OrderBy(q => q.N)) { if (e.K == 0) { if (w != null) W.Add(w + string.Join(",", p) + "]]"); w = "[" + e.A + "," + e.B + ",["; p.Clear(); } else foreach (char c in e.P) if (c >= 10) p.Add(((int)c).ToString()); }
        if (w != null) W.Add(w + string.Join(",", p) + "]]"); all.Append(i > 0 ? ",\n[" : "[").Append(string.Join(",", W)).Append("]");
      } }
    return all.Append("]").ToString(); }
}
'@
$t = [IO.File]::ReadAllText($In) | ConvertFrom-Json
[IO.File]::WriteAllText($Out, [Phones]::Run([string[]]$t))
