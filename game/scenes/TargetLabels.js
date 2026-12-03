import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
// One depth-tested world billboard batch and one atlas; no screen-position targets.
export class TargetLabels {
  constructor(scene,terrain){
    this.scene=scene;this.terrain=terrain;this.items=[];this.positions=new Float32Array(36);
    this.mesh=new Mesh('target-distance-labels',scene);this.mesh.isPickable=false;
    const data=new VertexData();data.positions=this.positions;data.indices=[];data.uvs=[];
    for(let i=0;i<3;i++){const v=i*4;data.indices.push(v,v+1,v+2,v+1,v+3,v+2);const hi=1-i/3,lo=1-(i+1)/3;data.uvs.push(0,lo,1,lo,0,hi,1,hi);}
    data.applyToMesh(this.mesh,true);
    this.material=new StandardMaterial('target-label-ink',scene);this.material.disableLighting=true;
    this.material.emissiveColor=Color3.White();this.material.backFaceCulling=false;this.material.fogEnabled=false;
    if(globalThis.document?.createElement){this.texture=new DynamicTexture('target-label-atlas',{width:512,height:192},scene,false);
      this.texture.hasAlpha=true;this.material.diffuseTexture=this.texture;this.material.useAlphaFromDiffuseTexture=true;}
    this.mesh.material=this.material;this.mesh.setEnabled(false);
    this.observer=scene.onBeforeRenderObservable.add(()=>this.faceCamera());
  }
  update(items){
    this.items=items;this.mesh.setEnabled(Boolean(this.texture&&items.length));
    const key=items.map(i=>i.text).join('|');if(!this.texture||key===this.key)return;this.key=key;
    const ctx=this.texture.getContext();ctx.clearRect(0,0,512,192);ctx.font='bold 32px Arial';ctx.textAlign='center';ctx.lineJoin='round';
    items.forEach((item,i)=>{ctx.lineWidth=5;ctx.strokeStyle='#172c29';ctx.strokeText(item.text,256,i*64+42);ctx.fillStyle=item.color;ctx.fillText(item.text,256,i*64+42);});this.texture.update();
  }
  faceCamera(){
    const c=this.scene.activeCamera;if(!c||!this.mesh.isEnabled())return;
    c.getViewMatrix();const matrix=c.getWorldMatrix(),right=Vector3.TransformNormal(new Vector3(1,0,0),matrix),up=Vector3.TransformNormal(new Vector3(0,1,0),matrix);
    for(let i=0;i<3;i++){const item=this.items[i],center=item?new Vector3(item.position.x,item.position.y,item.position.z):Vector3.Zero();
      const h=item?Vector3.Distance(center,c.globalPosition)*2*Math.tan(c.fov/2)*30/this.scene.getEngine().getRenderHeight():0;
      const vertices=[];
      for(let j=0;j<4;j++)vertices.push(center.add(right.scale((j%2?.5:-.5)*h*8)).add(up.scale(((j>=2?.5:-.5)+(item?.offsetY??0)/30)*h)));
      // The lower half of a world billboard can otherwise cut into the ground,
      // especially after moving the pin caption below its marker in Top View.
      const lift=item?Math.max(0,...vertices.map(q=>this.terrain.heightAt(q.x,q.z)+.12-q.y)):0;
      vertices.forEach((q,j)=>{q.y+=lift;this.positions.set(q.asArray(),i*12+j*3);});}
    this.mesh.updateVerticesData(VertexBuffer.PositionKind,this.positions,true);
  }
  dispose(){this.scene.onBeforeRenderObservable.remove(this.observer);this.mesh.dispose();this.material.dispose();this.texture?.dispose();}
}
