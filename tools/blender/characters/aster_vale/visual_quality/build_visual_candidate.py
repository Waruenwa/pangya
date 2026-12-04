"""Rebuild a separate quality candidate from the established authoring pipeline.
Original refined mesh, prior animated candidates and runtime files are read-only.
"""
from pathlib import Path
D=Path(__file__).resolve().parent
source=D.parent/'animation/build_animation.py'
code=source.read_text()
code=code.replace("FPS=120", "FPS=120")
code=code.replace("GRIP=Vector((.36,0,1.12))", "GRIP=Vector((.33,0,1.19))")
code=code.replace("lean=rot(rest['hips'].translation,26)", "# Retain old yaw/weight transfer, reduce forced knee dip and torso hunch.\n  for n in torso:\n   if n!='root':torso[n].translation.z*=.35\n  lean=rot(rest['hips'].translation,18)")
code=code.replace("  for n in ['root','hips','spine','chest','neck','head']:", """  # Preserve planted feet without overextending a nearly straight leg.
  drop=0.
  for side in ['R','L']:
   od=oldpose['foot.'+side]@oldrest['foot.'+side].inverted();angle=math.atan2(od[0][2],od[0][0])
   ankle=(around(TOES[side],Matrix.Rotation(angle,4,'Y'))@rest['foot.'+side]).translation
   hip=torso['hips']@arm.bones['thigh.'+side].head_local
   reach=arm.bones['thigh.'+side].length+arm.bones['shin.'+side].length-.004
   horizontal=(hip.x-ankle.x)**2+(hip.y-ankle.y)**2
   allowed=ankle.z+math.sqrt(max(0,reach*reach-horizontal))
   drop=min(drop,allowed-hip.z)
  for n in torso:
   if n!='root':torso[n].translation.z+=drop
  for n in ['root','hips','spine','chest','neck','head']:""")
code=code.replace("pole=start+Vector((-.15,-.28 if side=='R'else .28,-.25))", "pole=start+Vector((.10,-.16 if side=='R'else .16,-.34))")
code=code.replace("'aster-animated.candidate.glb'", "'aster-visual.candidate.glb'").replace("'aster-animated.blend'", "'aster-visual.blend'")
# This script executes with its own path so all new outputs stay in visual_quality.
exec(compile(code,str(source),'exec'),{'__file__':__file__,'__name__':'__main__'})
