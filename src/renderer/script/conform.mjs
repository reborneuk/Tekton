// Resolve references within each script scope, before committing any document changes.
export function buildScriptNodes(specs, nativeNode, conformArtwork, retainConformProfile) {
  const nodes=[];
  for(const spec of specs) {
    let node=nativeNode(spec);
    if(spec.conform) {
      const {targetIndex,...options}=spec.conform;
      const target=nodes[targetIndex];
      if(!target||target.hole||node.hole) throw Error('Conform requires solid artwork and target.');
      const result=conformArtwork(node,target,options.mode==='engraved'?{...options,engravingClearance:0.1}:options);
      const relief=result.at(-1);
      retainConformProfile(node,relief,options.mode);
      if(options.mode==='inlaid') nodes[targetIndex]=result[0];
      node=relief;
    }
    nodes.push(node);
  }
  return nodes;
}
