"""Re-author the existing golfer's arm proportions and forward golf address."""
from pathlib import Path
D=Path(__file__).resolve().parent
source=D.parent/'animation/build_animation.py'
code=source.read_text()
# Elongate the existing arm mesh smoothly from its shoulders, retaining all UVs.
marker='raw=np.array([v.co[:]for v in mesh.data.vertices])'
deform='''
for vertex in mesh.data.vertices:
 x,y,z=vertex.co
 influence=smooth((abs(y)-(.18+.08*(1-smooth((z-1.05)/.15))))/.06)*smooth((z-.78)/.09)*(1-smooth((z-1.48)/.07))
 vertex.co.z+=(1.49+(z-1.49)*1.44-z)*influence
 vertex.co.y+=((1 if y>0 else -1)*(.225+(abs(y)-.225)*1.08)-y)*influence
mesh.data.update()
'''
code=code.replace(marker,deform+marker)
code=code.replace("el=(.035,sgn*.300,1.245);wr=(.035,sgn*.357,1.070);tip=(.045,sgn*.365,.945)","el=(.035,sgn*.306,1.137);wr=(.035,sgn*.368,.885);tip=(.045,sgn*.376,.705)")
code=code.replace('GRIP=Vector((.36,0,1.12))','GRIP=Vector((.54,0,.94))')
code=code.replace("lean=rot(rest['hips'].translation,26)","""for n in torso:
   if n!='root':
    torso[n].translation.z*=.45
    torso[n].translation.x-=.055
  lean=rot(rest['hips'].translation,38)""")
code=code.replace("  for n in ['root','hips','spine','chest','neck','head']:", """  drop=0.
  for side in ['R','L']:
   od=oldpose['foot.'+side]@oldrest['foot.'+side].inverted();angle=math.atan2(od[0][2],od[0][0])
   ankle=(around(TOES[side],Matrix.Rotation(angle,4,'Y'))@rest['foot.'+side]).translation
   hip=torso['hips']@arm.bones['thigh.'+side].head_local
   reach=arm.bones['thigh.'+side].length+arm.bones['shin.'+side].length-.012
   horizontal=(hip.x-ankle.x)**2+(hip.y-ankle.y)**2
   allowed=ankle.z+math.sqrt(max(0,reach*reach-horizontal))
   drop=min(drop,allowed-hip.z)
  for n in torso:
   if n!='root':torso[n].translation.z+=drop
  for n in ['root','hips','spine','chest','neck','head']:""")
code=code.replace("pole=start+Vector((-.15,-.28 if side=='R'else .28,-.25))", "pole=start+Vector((.12,-.10 if side=='R'else .10,-.5))")
code=code.replace("'aster-animated.candidate.glb'","'aster-address-v2.glb'").replace("'aster-animated.blend'","'aster-address-v2.blend'")
exec(compile(code,str(source),'exec'),{'__file__':__file__,'__name__':'__main__'})
