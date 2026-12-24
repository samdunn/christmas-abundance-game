# Blender ships an audio library with Opus and MP3 encoders: blender -b --factory-startup -P encode.py -- <wav folder> <out folder>
# Radio voices stop at 4 kHz anyway, so they get fewer bits. The announcer gets the most.
import aud, sys, os
from concurrent.futures import ThreadPoolExecutor
src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(dst, exist_ok=True)
def one(f):
    rate, opus, mp3 = (16000, 12000, 24000) if f.startswith(('mrs', 'elf')) else (32000, 40000, 64000) if f.startswith('announcer') else (24000, 24000, 48000) if f.startswith('ho') else (16000, 18000, 24000); s = aud.Sound(os.path.join(src, f))
    s.resample(48000, 3).write(os.path.join(dst, f[:-4] + '.ogg'), 48000, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_OGG, aud.CODEC_OPUS, opus)
    s.resample(rate, 3).write(os.path.join(dst, f[:-4] + '.mp3'), rate, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_MP3, aud.CODEC_MP3, mp3)
files = sorted(f for f in os.listdir(src) if f.endswith('.wav'))
with ThreadPoolExecutor(3) as ex: list(ex.map(one, files))
print('encoded', len(files))
