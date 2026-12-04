"""Bone heat on a welded proxy; transfer weights, retain untouched render topology."""
from mathutils.kdtree import KDTree

def apply(bpy,mesh,rig):
 proxy=mesh.copy();proxy.data=mesh.data.copy();proxy.name='Temporary_Welded_Weight_Proxy';bpy.context.scene.collection.objects.link(proxy)
 proxy.vertex_groups.clear();proxy.modifiers.clear();bpy.ops.object.select_all(action='DESELECT');proxy.select_set(True);bpy.context.view_layer.objects.active=proxy
 bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.remove_doubles(threshold=.00001);bpy.ops.object.mode_set(mode='OBJECT')
 rig.data.pose_position='REST';rig.select_set(True);bpy.context.view_layer.objects.active=rig;bpy.ops.object.parent_set(type='ARMATURE_AUTO');bpy.context.view_layer.update()
 tree=KDTree(len(proxy.data.vertices))
 for v in proxy.data.vertices:tree.insert(v.co,v.index)
 tree.balance();allweights=[]
 for v in mesh.data.vertices:
  idx=tree.find(v.co)[1];weights={proxy.vertex_groups[g.group].name:g.weight for g in proxy.data.vertices[idx].groups if g.weight>1e-6}
  z=v.co.z;side='R'if v.co.y<0 else'L'
  if z>=1.665:weights={'head':1.}
  elif z<=.235:weights={'foot.'+side:1.}
  elif .87<z<1.12 and abs(v.co.y)>.28:
   t=max(0,min(1,(z-1.015)/.105));t=t*t*(3-2*t)
   weights={n:w*t for n,w in weights.items()};weights['hand.'+side]=weights.get('hand.'+side,0)+(1-t)
  if not weights:raise RuntimeError('Heat weighting left vertex unweighted')
  weights=dict(sorted(weights.items(),key=lambda p:-p[1])[:4]);total=sum(weights.values());allweights.append({n:w/total for n,w in weights.items()})
 mesh.vertex_groups.clear()
 for b in rig.data.bones:
  if b.use_deform:mesh.vertex_groups.new(name=b.name)
 for i,weights in enumerate(allweights):
  for name,weight in weights.items():mesh.vertex_groups[name].add([i],weight,'REPLACE')
 bpy.data.objects.remove(proxy,do_unlink=True);rig.data.pose_position='POSE';bpy.context.view_layer.update();print('HEAT_WEIGHT_TRANSFER_COMPLETE',len(allweights),flush=True)
