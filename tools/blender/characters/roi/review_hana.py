"""Build honest source/ROI comparison images and synchronized 60 FPS videos."""
import json
import os
import shutil
import subprocess
from pathlib import Path

D=Path(__file__).resolve().parent
OUT=D/'hana'
REF=D/'references'
FF=os.environ.get('FFMPEG') or shutil.which('ffmpeg')
if not FF:
    import imageio_ffmpeg
    FF=imageio_ffmpeg.get_ffmpeg_exe()
FONT='/System/Library/Fonts/Supplemental/Arial.ttf'
def run(args):
    subprocess.run([FF,'-hide_banner','-loglevel','error','-y',*map(str,args)],check=True)

report=json.loads((OUT/'validation.json').read_text())
comparison=OUT/'comparisons';comparison.mkdir(exist_ok=True)
for key in report['milestones']:
    name=key['name'];offset=key['source_frame_offset']
    ref=REF/'hana-normal-frames'/f'frame-{offset+1:04d}.png'
    roi=OUT/'previews'/f'{name}.png'
    title=f"{name} - source {key['source_seconds']:.3f}s - ROI frame {key['frame']}"
    filt=(f"[0:v][1:v]hstack=inputs=2,pad=960:400:0:40:color=0x102637,"
          f"drawtext=fontfile={FONT}:text='{title}':fontcolor=white:fontsize=16:x=12:y=12[v]")
    run(['-i',ref,'-i',roi,'-filter_complex',filt,'-map','[v]','-frames:v','1',comparison/f'{name}.png'])
inputs=[]
for key in report['milestones']:inputs.extend(['-i',comparison/f"{key['name']}.png"])
run([*inputs,'-filter_complex',''.join(f'[{i}:v]' for i in range(8))+
     'xstack=inputs=8:layout=0_0|960_0|0_400|960_400|0_800|960_800|0_1200|960_1200[v]',
     '-map','[v]','-frames:v','1',OUT/'Hana_ROI_KeyPose_Comparison.png'])

frames=OUT/'frames'
if (frames/'0001.png').exists() and (frames/'0144.png').exists():
    run(['-framerate','60','-i',frames/'%04d.png','-frames:v','144','-c:v','libx264',
         '-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',OUT/'ROI_Hana_NormalShot.mp4'])
    filt=(f"[0:v]fps=60,trim=duration=2.4,setpts=PTS-STARTPTS[a];"
          f"[1:v]trim=duration=2.4,setpts=PTS-STARTPTS[b];[a][b]hstack=inputs=2,"
          f"pad=960:400:0:40:color=0x102637,"
          f"drawtext=fontfile={FONT}:text='Hana original 30 FPS':fontcolor=white:fontsize=18:x=12:y=12,"
          f"drawtext=fontfile={FONT}:text='ROI reconstruction 60 FPS':fontcolor=white:fontsize=18:x=492:y=12[v]")
    run(['-ss','7.6','-t','2.4','-i',REF/'hana-hio-candidate.webm','-i',OUT/'ROI_Hana_NormalShot.mp4',
         '-filter_complex',filt,'-map','[v]','-an','-r','60','-frames:v','144','-c:v','libx264',
         '-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',OUT/'Hana_ROI_SideBySide.mp4'])
    run(['-i',OUT/'Hana_ROI_SideBySide.mp4','-vf','setpts=4*PTS','-an','-r','60','-c:v','libx264',
         '-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',OUT/'Hana_ROI_SideBySide_Slow.mp4'])
print('HANA_REVIEW_READY',OUT)
