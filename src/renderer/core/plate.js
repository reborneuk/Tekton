import {nodeToMesh,meshNode} from './meshops.js';
import {plateRegion,buildPlate} from './plate.mjs';
import {getGeometry} from './geometry.js';
import {toSolid} from './solid.js';
export function selectPlate(source,hit,angle){return plateRegion(nodeToMesh(source),hit.point.toArray(),hit.normal.toArray(),angle);}
export function createPlate(source,region,thickness,direction){const n=meshNode(buildPlate(region,thickness,direction),{color:'#90a4ae'},{name:`${source.name||'Object'} plate`});const s=toSolid(getGeometry(n));if(!s)throw Error('Plate is not a valid closed solid. Reduce thickness or sensitivity.');s.delete();return n;}
