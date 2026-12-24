"""The picture of a Santa for the picker, straight from the model's own studio, on the processor so it never disturbs the graphics card.
  blender -b -t 4 "Buff Santa.blend" --python-exit-code 1 -P tools/blender/santa_picture.py -- <frame> <out.png>      then: node tools/santa-picture.mjs <out.png> <id>
"""
import bpy, sys
frame, out = sys.argv[sys.argv.index('--') + 1:][:2]; s = bpy.context.scene
s.frame_set(int(frame)); s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 40; s.cycles.use_denoising = True; s.cycles.denoiser = 'OPENIMAGEDENOISE'; s.cycles.denoising_use_gpu = False
bpy.data.objects['Sweep'].hide_render = True; s.render.film_transparent = True; s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 1000, 1100, 100
s.camera.data.lens *= .78; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.filepath = out; bpy.ops.render.render(write_still=True)
