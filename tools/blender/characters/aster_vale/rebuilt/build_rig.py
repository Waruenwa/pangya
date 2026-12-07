"""Skin the newly modelled components and adapt the existing six golf motion clips."""
from pathlib import Path
D=Path(__file__).resolve().parent
source=D.parent/'animation/build_animation.py'
code=source.read_text()
code=code.replace('FPS=120','FPS=240').replace('intervals*2','intervals*4')
code=code.replace('i//2+1,subframe=(i%2)/2','i//4+1,subframe=(i%4)/4')
code=code.replace("bpy.ops.wm.open_mainfile(filepath=str(D.parent/'aster-reference.blend'))", "bpy.ops.wm.open_mainfile(filepath=str(D/'rebuilt-source.blend'))")
code=code.replace("mesh=next(o for o in s.objects if o.type=='MESH')", "mesh=bpy.data.objects['Rebuilt_Export']")
a=code.index('zmin=min(');b=code.index('raw=np.array',a)
code=code[:a]+"T=Matrix.Identity(4)\n"+code[b:]
code=code.replace('raw=np.array', """for vertex in mesh.data.vertices:
 if vertex.co.z<=.26:
  for group in mesh.vertex_groups:group.remove([vertex.index])
  mesh.vertex_groups['foot.'+('R'if vertex.co.y<0 else'L')].add([vertex.index],1,'REPLACE')
raw=np.array""")
# The fresh component mesh already has anatomy-restricted weights.
a=code.index('# Smooth analytic weights');b=code.index("mod=mesh.modifiers.new",a)
code=code[:a]+"assert all(v.groups and abs(sum(g.weight for g in v.groups)-1)<1e-5 for v in mesh.data.vertices)\n"+code[b:]
code=code.replace("bone('hips',(.04,0,1.02),(.035,0,1.16),'root');bone('spine',(.035,0,1.16),(.025,0,1.35),'hips');bone('chest',(.025,0,1.35),(.015,0,1.55),'spine');bone('neck',(.015,0,1.55),(.025,0,1.65),'chest');bone('head',(.025,0,1.65),(.035,0,1.95),'neck')", "bone('hips',(.0,0,1.03),(.0,0,1.20),'root');bone('spine',(.0,0,1.20),(.0,0,1.42),'hips');bone('chest',(.0,0,1.42),(.0,0,1.62),'spine');bone('neck',(.0,0,1.62),(.0,0,1.78),'chest');bone('head',(.0,0,1.78),(.0,0,2.03),'neck')")
code=code.replace("sh=(.02,sgn*.225,1.49);el=(.035,sgn*.300,1.245);wr=(.035,sgn*.357,1.070);tip=(.045,sgn*.365,.945)", "sh=(-.011,sgn*.230,1.565);el=(.0,sgn*.319,1.282);wr=(.009,sgn*.448,.997);tip=(.014,sgn*.454,.887)")
code=code.replace("(.015,0,1.52),sh", "(.0,0,1.57),sh")
code=code.replace("(.05,sgn*.110,1.04),(.055,sgn*.165,.61)","(.0,sgn*.09,1.03),(.0,sgn*.15,.633)")
code=code.replace("(.055,sgn*.165,.61),(.065,sgn*.255,.19)","(.0,sgn*.15,.633),(-.012,sgn*.214,.18)")
code=code.replace("(.065,sgn*.255,.19),(.29,sgn*.275,.075)","(-.012,sgn*.214,.18),(.19,sgn*.214,.05)")
code=code.replace('GRIP=Vector((.36,0,1.12))','GRIP=Vector((.54,0,.96))')
code=code.replace("lean=rot(rest['hips'].translation,26)","""for n in torso:
   if n!='root':
    torso[n].translation.z*=.4
    torso[n].translation.x-=.04
  lean=rot(rest['hips'].translation,42)""")
code=code.replace("  for n in ['root','hips','spine','chest','neck','head']:","""  drop=0.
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
code=code.replace("if n in ['neck','head']:delta=delta@rot(rest['neck'].translation,-12)","if n=='head':delta=delta@rot(rest['neck'].translation,8)")
code=code.replace("pole=start+Vector((-.15,-.28 if side=='R'else .28,-.25))", "pole=start+Vector((.08,-.12 if side=='R'else .12,-.45))")
code=code.replace("'aster-animated.candidate.glb'","'aster-rebuilt.glb'").replace("'aster-animated.blend'","'aster-rebuilt.blend'")
code=code.replace("'triangles':topology[1]","'triangles':sum(len(p.vertices)-2 for p in mesh.data.polygons)")
code=code.replace("'source_transform':[list(r)for r in T]", "'source_transform':[list(r)for r in T]")
code=code.replace(";S=2.05", ";S=1")
code=code.replace("'source_to_pipeline_scale']=S", "'source_to_pipeline_scale']=1")
exec(compile(code,str(source),'exec'),{'__file__':__file__,'__name__':'__main__'})
