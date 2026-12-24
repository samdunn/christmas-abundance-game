# Kokoro 82M v1.0 (a free voice model, Apache 2.0) on this PC without installing anything: Blender's Python has numpy,
# and the ONNX runtime that is already here (PowerToys, else Windows' own) is called directly. Processor only, 4 threads at most.
#   PY="C:/Program Files/Blender Foundation/Blender 5.1/5.1/python/bin/python.exe"
#   "$PY" tools/voice/kokoro.py --selftest                        proves that the runtime works, needs no model
#   "$PY" tools/voice/kokoro.py --check  [--dir <folder of the model>] what is there, does the model open, does the token table agree
#   "$PY" tools/voice/kokoro.py --jobs jobs.json --out folder     [{ id, voice, ipa, speed, down, row, ref, words }] -> id.wav + kokoro.json
# THE FOLDER (never in the repo): any layout with model*.onnx and the voices as NAME.bin, tokenizer.json (or config.json) if there is one
#   voice   "am_onyx"   "am_onyx*.6+bm_george*.4" = a blend   "am_onyx/bm_george" = the sound of one, the way of speaking of the other
#   down    semitones lower by playing it slower (deeper AND a bigger body). The tempo stays what speed says
#   ref     the same line read by a Windows voice, words = its word times: the word times of the new reading are found by laying one over the other
import ctypes as C, glob, json, os, struct, sys, time
import numpy as np

RATE, STEP = 24000, 600  # one step of the model's own timing = 600 samples
RUNTIMES = [r'C:\Program Files\PowerToys\onnxruntime.dll', r'C:\Windows\System32\onnxruntime.dll']

# ---------- the token table
# SURE: this is the public symbol string of the model family, the number is simply the place in the string. Every number of the
# example sentence on the model page fits it (h 50, ʊ 135, ˈ 156, ɹ 123, ə 83, ʃ 131, ŋ 112 ...).
SYMBOLS = '$;:,.!?¡¿—…"«»“” ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘'
TOKENS = {c: i for i, c in enumerate(SYMBOLS)}; TOKENS['ᵻ'] = 177
# LESS SURE, from memory: version 1.0 writes the double vowels as one capital letter and has two extra signs. TOKENIZER FILE GOES HERE:
# put tokenizer.json next to the model and it replaces all of this, --check prints every difference.
TOKENS.update({'A': 24, 'I': 25, 'O': 31, 'Q': 33, 'S': 35, 'T': 36, 'W': 39, 'Y': 41, 'ᵊ': 42})
DOUBLE = {'A': 'eɪ', 'I': 'aɪ', 'O': 'oʊ', 'W': 'aʊ', 'Y': 'ɔɪ', 'Q': 'əʊ', 'T': 'ɾ', 'ᵊ': 'ə'}  # the same sounds in plain IPA, if the file does not know the short form


def find_vocab(o):  # the first {";": 1, ...} anywhere in the file
    if isinstance(o, dict):
        if ';' in o and 'ɹ' in o: return o
        for v in o.values():
            r = find_vocab(v)
            if r: return r
    if isinstance(o, list):
        if o and isinstance(o[0], (list, tuple)) and any(q[0] == 'ɹ' for q in o if q): return {q[0]: i for i, q in enumerate(o)}
        for v in o:
            r = find_vocab(v) if isinstance(v, (dict, list)) else None
            if r: return r
    return None


def ids(ipa, table):
    out, lost = [], []
    for c in ipa:
        if c in table: out.append(int(table[c])); continue
        two = DOUBLE.get(c, '')
        if two and all(q in table for q in two): out += [int(table[q]) for q in two]
        else: lost.append(c)
    return out[:510], lost


# ---------- the runtime, through its C function table. The places come from the official header (they are frozen since version 1)
AT = dict(GetErrorMessage=2, CreateEnv=3, CreateSession=7, CreateSessionFromArray=8, Run=9, CreateSessionOptions=10, SetSessionGraphOptimizationLevel=23, SetIntraOpNumThreads=24, SetInterOpNumThreads=25,
          SessionGetInputCount=30, SessionGetOutputCount=31, SessionGetInputTypeInfo=33, SessionGetOutputTypeInfo=34, SessionGetInputName=36, SessionGetOutputName=37, CreateTensorWithDataAsOrtValue=49, GetTensorMutableData=51,
          CastTypeInfoToTensorInfo=55, GetTensorElementType=60, GetDimensionsCount=61, GetDimensions=62, GetTensorTypeAndShape=65, CreateCpuMemoryInfo=69, AllocatorFree=76, GetAllocatorWithDefaultOptions=78,
          ReleaseStatus=93, ReleaseSession=95, ReleaseValue=96, ReleaseTypeInfo=98, ReleaseTensorTypeAndShapeInfo=99)
P, PP, Z, I = C.c_void_p, C.POINTER(C.c_void_p), C.c_size_t, C.c_int
KIND = {1: np.float32, 6: np.int32, 7: np.int64, 10: np.float16, 11: np.float64}; CODE = {np.dtype(v): k for k, v in KIND.items()}


class Runtime:
    def __init__(self, path):
        class Base(C.Structure): _fields_ = [('GetApi', C.CFUNCTYPE(P, C.c_uint32)), ('GetVersionString', C.CFUNCTYPE(C.c_char_p))]
        self.path, self.dll = path, C.WinDLL(path); self.dll.OrtGetApiBase.restype = C.POINTER(Base); base = self.dll.OrtGetApiBase().contents
        self.version = base.GetVersionString().decode(); table = base.GetApi(11)
        if not table: raise RuntimeError('this runtime is too old')
        self.table = C.cast(table, PP); self.void = lambda name, *a: C.CFUNCTYPE(None, P)(self.table[AT[name]])(*a)
        self.message = C.CFUNCTYPE(C.c_char_p, P)(self.table[AT['GetErrorMessage']]); self.env = P(); self.call('CreateEnv', (I, C.c_char_p, PP), 3, b'voice', C.byref(self.env))
        self.mem = P(); self.call('CreateCpuMemoryInfo', (I, I, PP), 1, 0, C.byref(self.mem)); self.alloc = P(); self.call('GetAllocatorWithDefaultOptions', (PP,), C.byref(self.alloc))

    def call(self, name, types, *a):
        s = C.CFUNCTYPE(P, *types)(self.table[AT[name]])(*a)
        if s: t = self.message(s).decode('utf8', 'replace'); self.void('ReleaseStatus', s); raise RuntimeError(name + ': ' + t)


class Session:
    def __init__(self, rt, model, threads=4):
        self.rt = rt; o = P(); rt.call('CreateSessionOptions', (PP,), C.byref(o)); rt.call('SetIntraOpNumThreads', (P, I), o, max(1, min(4, threads))); rt.call('SetInterOpNumThreads', (P, I), o, 1); rt.call('SetSessionGraphOptimizationLevel', (P, I), o, 99); self.s = P()
        if isinstance(model, bytes): rt.call('CreateSessionFromArray', (P, C.c_char_p, Z, P, PP), rt.env, model, len(model), o, C.byref(self.s))
        else: rt.call('CreateSession', (P, C.c_wchar_p, P, PP), rt.env, os.path.abspath(model), o, C.byref(self.s))
        self.inputs, self.outputs = self.ports('Input'), self.ports('Output')

    def ports(self, side):
        rt, n, out = self.rt, Z(), []; rt.call(f'SessionGet{side}Count', (P, C.POINTER(Z)), self.s, C.byref(n))
        for i in range(n.value):
            c = P(); rt.call(f'SessionGet{side}Name', (P, Z, P, PP), self.s, i, rt.alloc, C.byref(c)); name = C.cast(c, C.c_char_p).value.decode(); rt.call('AllocatorFree', (P, P), rt.alloc, c)
            t = P(); rt.call(f'SessionGet{side}TypeInfo', (P, Z, PP), self.s, i, C.byref(t)); info = P(); rt.call('CastTypeInfoToTensorInfo', (P, PP), t, C.byref(info)); out.append((name, *self.shape(info))); rt.void('ReleaseTypeInfo', t)
        return out

    def shape(self, info):
        rt, k, n = self.rt, I(), Z(); rt.call('GetTensorElementType', (P, C.POINTER(I)), info, C.byref(k)); rt.call('GetDimensionsCount', (P, C.POINTER(Z)), info, C.byref(n)); d = (C.c_int64 * max(1, n.value))(); rt.call('GetDimensions', (P, C.POINTER(C.c_int64), Z), info, d, n.value)
        return k.value, list(d)[:n.value]

    def run(self, feed):
        rt, names, vals, keep = self.rt, [], [], []
        for k, a in feed.items():
            a = np.ascontiguousarray(a); d = (C.c_int64 * a.ndim)(*a.shape); v = P(); rt.call('CreateTensorWithDataAsOrtValue', (P, P, Z, C.POINTER(C.c_int64), Z, I, PP), rt.mem, a.ctypes.data, a.nbytes, d, a.ndim, CODE[a.dtype], C.byref(v)); names.append(k.encode()); vals.append(v.value); keep.append((a, d))
        n, m = len(names), len(self.outputs); res = (P * m)(); S = C.c_char_p
        rt.call('Run', (P, P, C.POINTER(S), PP, Z, C.POINTER(S), Z, PP), self.s, None, (S * n)(*names), (P * n)(*vals), n, (S * m)(*[q[0].encode() for q in self.outputs]), m, res); out = {}
        for (name, *_), v in zip(self.outputs, res):
            info = P(); rt.call('GetTensorTypeAndShape', (P, PP), v, C.byref(info)); kind, dims = self.shape(info); rt.void('ReleaseTensorTypeAndShapeInfo', info); data = P(); rt.call('GetTensorMutableData', (P, PP), v, C.byref(data))
            t = np.dtype(KIND[kind]); size = int(np.prod(dims)) if dims else 1; out[name] = np.frombuffer(C.string_at(data, size * t.itemsize), t).reshape(dims).copy(); rt.void('ReleaseValue', v)
        for v in vals: rt.void('ReleaseValue', v)
        return out


def runtime():
    errors = []
    for p in RUNTIMES:
        if not os.path.exists(p): errors.append(p + ': not there'); continue
        try: return Runtime(p)
        except Exception as e: errors.append(f'{p}: {e}')
    raise SystemExit('no ONNX runtime that works\n' + '\n'.join(errors))


# ---------- a stand-in model with the same doors as Kokoro (ids, style, speed in, sound out), written by hand: ids * mean(style) / speed
def tiny():
    def num(n):
        b = b''
        while True:
            b += bytes([n & 127 | (128 if n > 127 else 0)]); n >>= 7
            if not n: return b
    f = lambda no, v: num(no << 3) + num(v) if isinstance(v, int) else num(no << 3 | 2) + num(len(v)) + v; s = lambda no, t: f(no, t.encode())
    port = lambda name, kind, dims: s(1, name) + f(2, f(1, f(1, kind) + f(2, b''.join(f(1, s(2, d) if isinstance(d, str) else f(1, d)) for d in dims))))
    node = lambda op, i, o, a=b'': f(1, b''.join(s(1, q) for q in i) + s(2, o) + s(4, op) + a)
    g = node('Cast', ['input_ids'], 'a', f(5, s(1, 'to') + f(3, 1) + f(20, 2))) + node('ReduceMean', ['style'], 'm') + node('Mul', ['a', 'm'], 'b') + node('Div', ['b', 'speed'], 'waveform') + s(2, 'g')
    g += f(11, port('input_ids', 7, [1, 'n'])) + f(11, port('style', 1, [1, 256])) + f(11, port('speed', 1, [1])) + f(12, port('waveform', 1, [1, 'n'])); return f(1, 8) + s(2, 'voice') + f(7, g) + f(8, s(1, '') + f(2, 17))


def selftest():
    good = 0
    for p in RUNTIMES:
        if not os.path.exists(p): print('not there:', p); continue
        try:
            rt = Runtime(p); s = Session(rt, tiny()); r = np.random.default_rng(3); t = np.array([[0, *ids('kɹˈɪsməs, əbˈʌndəns!', TOKENS)[0], 0]], np.int64); st = r.random((1, 256), np.float32); sp = np.array([.7], np.float32)
            for _ in range(200): y = s.run(dict(input_ids=t, style=st, speed=sp))['waveform']
            off = float(np.abs(y - t * st.mean() / sp).max()); print('works' if off < 1e-3 else 'WRONG NUMBERS', rt.version, p, 'in', [q[0] for q in s.inputs], 'out', s.outputs, 'largest error %.1e' % off); good += off < 1e-3
            try: s.run(dict(input_ids=t)); print('WRONG: a missing input was not noticed')
            except RuntimeError as e: print('  a mistake is reported as text:', str(e)[:90])
        except Exception as e: print('FAILED', p, e)
    raise SystemExit(0 if good else 1)


# ---------- the model and its voices
class Kokoro:
    def __init__(self, folder, threads=4, model=None):
        walk = lambda pat: sorted(glob.glob(os.path.join(folder, '**', pat), recursive=True)); want = ['model.onnx', 'model_fp16.onnx', 'model_quantized.onnx', 'model_q8f16.onnx', 'model_uint8.onnx', 'model_uint8f16.onnx']
        found = walk('*.onnx'); found.sort(key=lambda p: want.index(os.path.basename(p)) if os.path.basename(p) in want else 99); self.model = model or (found[0] if found else None)
        self.voices = {os.path.splitext(os.path.basename(p))[0]: p for p in walk('*.bin') if os.path.getsize(p) == 510 * 256 * 4}; self.table, self.source = TOKENS, 'the table in this file (nothing to compare it with)'
        for p in walk('tokenizer.json') + walk('config.json') + walk('vocab.json'):
            v = find_vocab(json.load(open(p, encoding='utf8')))
            if v: self.table, self.source = v, p; break
        if not self.model: raise SystemExit(f'no model in {folder}. Needed there: model*.onnx and voices/NAME.bin')
        self.rt = runtime(); t = time.time(); self.s = Session(self.rt, self.model, threads); self.load = time.time() - t; self.cache = {}
        names = [q[0] for q in self.s.inputs]; self.names = dict(ids=next(n for n in names if 'id' in n or 'token' in n), style=next(n for n in names if 'style' in n or 'ref' in n), speed=next(n for n in names if 'speed' in n)); self.int = KIND[next(q[1] for q in self.s.inputs if q[0] == self.names['ids'])]; self.fspeed = KIND[next(q[1] for q in self.s.inputs if q[0] == self.names['speed'])]

    def one(self, name):
        if name not in self.cache:
            if name not in self.voices: raise RuntimeError(f'no voice {name}, there are: ' + ' '.join(self.voices))
            self.cache[name] = np.fromfile(self.voices[name], np.float32).reshape(510, 1, 256)
        return self.cache[name]

    def style(self, spec, row):
        def mix(t):
            parts = [(q.split('*') + ['1'])[:2] for q in t.split('+')]; w = sum(float(k) for _, k in parts); return sum(self.one(n.strip())[row] * (float(k) / w) for n, k in parts)
        a, _, b = spec.partition('/'); v = mix(a)
        if b: v = np.concatenate([v[:, :128], mix(b)[:, 128:]], 1)  # the first half is the sound of the voice, the second half melody and timing
        return v.astype(np.float32)

    def say(self, ipa, voice, speed=1.0, down=0.0, row=None):
        t, lost = ids(ipa, self.table); k = 2 ** (down / 12); r = self.s.run({self.names['ids']: np.array([[0, *t, 0]], self.int), self.names['style']: self.style(voice, min(509, len(t) if row is None else int(row))), self.names['speed']: np.array([speed * k], self.fspeed)})
        dur = next((v for n, v in r.items() if 'dur' in n.lower()), None); y = next(v for n, v in r.items() if 'dur' not in n.lower() and v.dtype.kind == 'f').reshape(-1).astype(np.float32); return y, int(round(RATE / k)), None if dur is None else np.asarray(dur).reshape(-1), lost


# ---------- word times of a new reading, from an old reading of the same line (features: how loud + the shape of the sound, 10 ms steps)
def read(p):
    b = open(p, 'rb').read(); o, fmt = 12, None
    while o + 8 <= len(b):
        k, n = b[o:o + 4], struct.unpack('<I', b[o + 4:o + 8])[0]
        if k == b'fmt ': fmt = struct.unpack('<HHIIHH', b[o + 8:o + 24])
        if k == b'data':
            d = b[o + 8:o + 8 + n]; x = np.frombuffer(d[:len(d) // 4 * 4], '<f4') if fmt[5] == 32 else np.frombuffer(d[:len(d) // 2 * 2], '<i2').astype(np.float32) / 32768; return x.reshape(-1, fmt[1]).mean(1).astype(np.float32), fmt[2]
        o += 8 + n + (n & 1)
    raise RuntimeError('no sound in ' + p)


def write(p, x, sr):
    d = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes(); open(p, 'wb').write(b'RIFF' + struct.pack('<I', 36 + len(d)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, sr, sr * 2, 2, 16) + b'data' + struct.pack('<I', len(d)) + d)


def shape_of(x, sr, bands=24, keep=12):
    n, hop = 512, .01 * sr; N = max(1, int(len(x) / hop)); win = int(.025 * sr); pad = np.concatenate([np.zeros(win // 2, np.float32), x, np.zeros(win * 2, np.float32)]); at = (np.arange(N) * hop).astype(int); F = pad[at[:, None] + np.arange(win)] * np.hanning(win); nf = 2 ** int(np.ceil(np.log2(max(n, win)))); S = np.abs(np.fft.rfft(F, nf)) ** 2; hz = np.fft.rfftfreq(nf, 1 / sr)
    mel = lambda f: 2595 * np.log10(1 + f / 700); e = 700 * (10 ** (np.linspace(mel(90), mel(min(7000, sr * .48)), bands + 2) / 2595) - 1); W = np.maximum(0, np.minimum((hz[None] - e[:-2, None]) / (e[1:-1] - e[:-2])[:, None], (e[2:, None] - hz[None]) / (e[2:] - e[1:-1])[:, None])); L = np.log(S @ W.T + S.sum(1).max() * 1e-7 + 1e-12)
    loud = L.mean(1); loud = np.clip((loud - np.percentile(loud, 95)) / 6, -1.2, .3); cep = L @ np.cos(np.pi * np.arange(1, keep + 1)[None] * (np.arange(bands)[:, None] + .5) / bands); on = loud > -.6; m = cep[on] if on.sum() > 8 else cep; cep = (cep - m.mean(0)) / (m.std(0) + 1e-6) * (loud[:, None] > -.75); return np.concatenate([cep * .5, loud[:, None] * 3, np.diff(loud, prepend=loud[0])[:, None] * 4], 1)


def align(ref, rsr, words, x, sr):
    A, B = shape_of(ref, rsr), shape_of(x, sr); n, m = len(A), len(B); cost = np.sqrt(np.maximum(0, (A ** 2).sum(1)[:, None] + (B ** 2).sum(1)[None] - 2 * A @ B.T)) + .15; D = np.empty((n, m)); D[0] = np.cumsum(cost[0])
    for i in range(1, n): up = D[i - 1] + .1; up[1:] = np.minimum(up[1:], D[i - 1, :-1]); b = up + cost[i]; S = np.cumsum(cost[i] + .1); D[i] = S + np.minimum.accumulate(b - S)
    i, j, path = n - 1, m - 1, np.zeros(n)
    while i > 0 or j > 0:
        path[i] = j
        if i == 0: break
        if j == 0: i -= 1; continue
        k = np.argmin([D[i - 1, j - 1], D[i - 1, j] + .1, D[i, j - 1] + .1]); i, j = i - (k != 2), j - (k != 1)
    return [[round(float(np.interp(w[0] * 100, np.arange(n), path)) / 100, 4), *w[1:]] for w in words]


def main():
    a = sys.argv[1:]; opt = lambda k, d=None: a[a.index('--' + k) + 1] if '--' + k in a else d
    try: C.windll.kernel32.SetPriorityClass(C.windll.kernel32.GetCurrentProcess(), 0x4000)  # everything else on the PC goes first
    except Exception: pass
    sys.stdout.reconfigure(encoding='utf8')
    if '--selftest' in a: selftest()
    if '--align' in a:  # [{ ref, words, wav }] -> word times, without the model
        print(json.dumps([align(*read(j['ref']), j['words'], *read(j['wav'])) for j in json.load(open(opt('align'), encoding='utf-8-sig'))])); return
    K = Kokoro(opt('dir') or os.environ.get('KOKORO') or 'kokoro', int(opt('threads', 4)), opt('model'))
    if '--check' in a:
        print('runtime', K.rt.version, K.rt.path); print('model', K.model, '%.0f MB, opened in %.1f s' % (os.path.getsize(K.model) / 1e6, K.load)); print('in', K.s.inputs); print('out', K.s.outputs); print('voices', ' '.join(K.voices) or 'NONE (NAME.bin, 522240 bytes each)'); print('tokens', K.source)
        for c in sorted(set(TOKENS) | set(K.table)):
            if TOKENS.get(c) != K.table.get(c) and len(c) == 1 and (c in K.table or c in 'ɑɔæɛɪiʊuʌəɜAIOWYbdfɡhjklmnŋpɹstTvwzʃʒʧʤθðˈˌᵊᵻ;:,.!?— '): print('  different:', c, 'here', TOKENS.get(c), 'there', K.table.get(c))
        return
    jobs, out, info = json.load(open(opt('jobs'), encoding='utf-8-sig')), opt('out', '.'), {}; os.makedirs(out, exist_ok=True); T = time.time(); sec = 0
    for j in jobs:
        try:
            y, sr, dur, lost = K.say(j['ipa'], j['voice'], float(j.get('speed') or 1), float(j.get('down') or 0), j.get('row')); write(os.path.join(out, j['id'] + '.wav'), y * min(1, .95 / (np.abs(y).max() + 1e-9)), sr); q = info[j['id']] = dict(seconds=round(len(y) / sr, 3)); sec += len(y) / sr
            if lost: q['lost'] = ''.join(lost); print('no token for', ' '.join(lost), 'in', j['id'])
            if dur is not None: q['steps'] = [float(v) for v in dur]
            if j.get('ref') and j.get('words'): q['words'] = align(*read(j['ref']), j['words'], y, sr)
        except Exception as e: print('FAILED', j['id'], e)
    json.dump(info, open(os.path.join(out, 'kokoro.json'), 'w', encoding='utf8')); print('rendered %d of %d, %.0f s of voice in %.0f s' % (len(info), len(jobs), sec, time.time() - T))


if __name__ == '__main__': main()
