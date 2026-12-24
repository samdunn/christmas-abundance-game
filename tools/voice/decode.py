# Backup decoder for recordings the browser cannot open (Apple Lossless and other oddities): blender -b --factory-startup -P decode.py -- in out.wav
import aud, sys
src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
aud.Sound(src).rechannel(1).resample(32000, 3).write(dst, 32000, aud.CHANNELS_MONO, aud.FORMAT_S16, aud.CONTAINER_WAV, aud.CODEC_PCM)
print('decoded')
