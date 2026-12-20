import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { featureEdges, edgeChains } from '../core/fillet-edges.js';
export class FilletPick {
  constructor(editor,mesh){
    this.editor=editor;this.mesh=mesh;this.geometry=mesh.geometry;this.selected=new Set();
    const p=mesh.geometry.attributes.position, idx=mesh.geometry.index;
    this.edges=featureEdges(Array.from({length:p.count},(_,i)=>[p.getX(i),p.getY(i),p.getZ(i)]),Array.from({length:idx?idx.count:p.count},(_,i)=>idx?idx.getX(i):i));
    this.follow=true;this.angle=30;this.chains=edgeChains(this.edges,this.angle);
    this.lines=[0xffb347,0x29c5ff].map(color=>{const line=new LineSegments2(new LineSegmentsGeometry(),new LineMaterial({color,linewidth:3,depthTest:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));line.visible=false;line.frustumCulled=false;line.raycast=()=>{};line.renderOrder=20;editor.viewport.helpers.add(line);return line;});
  }
  group(edge){return this.follow?(this.chains.get(edge)||[edge]):[edge];}
  configure(follow,angle){this.follow=follow;this.angle=angle;this.chains=edgeChains(this.edges,angle);this.selected.clear();this.hovered=null;this.draw(this.lines[0],[]);this.draw(this.lines[1],[]);}
  get count(){return new Set([...this.selected].map(e=>this.follow?this.chains.get(e):e)).size;}
  draw(line,edges){line.visible=edges.length>0;if(edges.length){line.geometry.dispose();line.geometry=new LineSegmentsGeometry().setPositions(edges.flatMap(e=>[...e.a,...e.b]));line.matrixAutoUpdate=false;line.matrix.copy(this.mesh.matrixWorld);line.matrixWorldNeedsUpdate=true;line.material.resolution.set(this.editor.viewport.width||1,this.editor.viewport.height||1);}this.editor.viewport.requestRender();}
  hover(event){
    let best=null, distance=Infinity;
    if(event){
      // Pick original feature edges by screen distance, even when the preview
      // has removed the surface underneath the pointer.
      const ray=this.editor.viewport.rayFromClient(event.clientX,event.clientY), a=new THREE.Vector3(),b=new THREE.Vector3(),onRay=new THREE.Vector3(),onEdge=new THREE.Vector3();const rect=this.editor.viewport.canvas.getBoundingClientRect(), camera=this.editor.viewport.camera;
      for(const edge of this.edges){a.fromArray(edge.a).applyMatrix4(this.mesh.matrixWorld);b.fromArray(edge.b).applyMatrix4(this.mesh.matrixWorld);ray.distanceSqToSegment(a,b,onRay,onEdge);const q=onEdge.clone().project(camera);const d=Math.hypot(rect.left+(q.x+1)*rect.width/2-event.clientX,rect.top+(1-q.y)*rect.height/2-event.clientY);if(d>10||d>=distance)continue;const candidates=[this.mesh,...[...this.editor.meshes.values()].filter(m=>m!==this.mesh&&m.visible)];const screenHit=this.editor.viewport.pick(rect.left+(q.x+1)*rect.width/2,rect.top+(1-q.y)*rect.height/2,candidates)[0];if(screenHit&&screenHit.point.distanceTo(onEdge)>Math.max(0.001,a.distanceTo(b)*0.002))continue;best=edge;distance=d;}
    }this.hovered=best;this.draw(this.lines[0],best?this.group(best):[]);return best;
  }
  click(event){const edge=this.hover(event);if(!edge)return;const group=this.group(edge),remove=event.shiftKey&&group.every(e=>this.selected.has(e));if(!event.shiftKey)this.selected.clear();for(const e of group){if(remove)this.selected.delete(e);else this.selected.add(e);}this.draw(this.lines[1],[...this.selected]);}
  dispose(){for(const line of this.lines){this.editor.viewport.helpers.remove(line);line.geometry.dispose();line.material.dispose();}this.editor.viewport.requestRender();}
}
