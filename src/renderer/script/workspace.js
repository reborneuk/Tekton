import * as THREE from 'three';
import { conformArtwork } from '../core/surface-conform.js';
import { retainConformProfile } from '../core/conform-history.js';
import { buildScriptNodes } from './conform.mjs';
import { makeShape, makeGroup } from '../core/doc.js';
import { defaultParams, CATALOG, nodeFromCatalog, KINDS } from '../core/shapes.js';
import { applyMeshOperation, mirrorNode, rimNode } from './operations.js';
import { sketchPolys } from '../ui/sketch.js';
import { extrusionNode } from '../core/io.js';
import { getGeometry } from '../core/geometry.js';
import { h, button, toast, confirmDialog } from '../ui/dom.js';
import { applyScriptNames } from './names.mjs';
import { parseScript, countScriptObjects, MAX_SCRIPT_BYTES, WARN_OBJECTS } from './parser.mjs';
import './workspace.css';
import { SCRIPT_RULES } from './reference.mjs';
import { isScriptFile, prepareScriptBatch, buildScriptBatch, arrangeScriptBatch } from './batch.mjs';
const example = `// Plate with two screw holes (millimetres)\nBOX "Plate" 80 50 5\nCOLOUR Blue\nCYLINDER "Left hole" 3 7\nMOVE -30 0 -1\nHOLE\nCYLINDER "Right hole" 3 7\nMOVE 30 0 -1\nHOLE\nGROUP ALL "Example Plate"`;
function nativeNode(spec) {
  if(spec.rimSource)return rimNode(nativeNode(spec.rimSource),spec);
  const n=spec.children ? makeGroup(buildNodes(spec.children),spec.mode) : spec.sketch ? extrusionNode(sketchPolys(spec.sketch.items),spec.name,spec.sketch.depth,{sketch:spec.sketch,mode:'extrude',angle:360}) : spec.catalogId ? nodeFromCatalog(CATALOG.find(e=>e.id===spec.catalogId)) : makeShape(spec.kind,defaultParams(spec.kind),spec.color,spec.name);
  if(spec.adjustments) n.adjustments=structuredClone(spec.adjustments);
  n.name=spec.name; if(spec.children && spec.explicitName)n.groupNameAssigned=true; if(spec.color!==undefined)n.color=spec.color; if(spec.hole!==undefined)n.hole=spec.hole;
  if(spec.params) n.params={...n.params,...spec.params};
  let scale=spec.size ? spec.size.map(x=>x/20) : [n.matrix[0],n.matrix[5],n.matrix[10]];
  if(spec.exactSize) {
    // Measure native geometry before rotation; sized builders use real millimetres.
    n.matrix=new THREE.Matrix4().makeScale(...(KINDS[n.kind].sized ? scale : [1,1,1])).toArray();
    const g=getGeometry(n); g.computeBoundingBox();
    const b=g.boundingBox.getSize(new THREE.Vector3());
    const dims=[b.x,b.y,b.z];
    if(dims.some(x=>!Number.isFinite(x)||x<=0))throw Error('Cannot size empty shape: '+n.name);
    scale=spec.size.map((x,i)=>x/dims[i]);
  }
  const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(...spec.rotation.map(x=>x*Math.PI/180),'XYZ'));
  n.matrix=new THREE.Matrix4().compose(new THREE.Vector3(...spec.position),q,new THREE.Vector3(...scale)).toArray();
  if(spec.mirror)return mirrorNode(n,spec.mirror);
  return spec.operation ? applyMeshOperation(n,spec.operation) : n;
}
const buildNodes=specs=>buildScriptNodes(specs,nativeNode,conformArtwork,retainConformProfile);
export class ScriptWorkspace {
  constructor(app,root) {
    this.app=app;
    this.editor=h('textarea',{class:'script-editor',spellcheck:false,placeholder:'Paste Tekton Script here…','aria-label':'Tekton Script'}); this.editor.value=example; this.savedText=example; this.loading=false;
    this.status=h('div',{class:'script-status',role:'status'},'Ready. Generate adds objects to the current 3D project.');
    this.file=h('input',{type:'file',accept:'.tks,.txt',multiple:true,style:{display:'none'},onchange:async()=>{try{const files=Array.from(this.file.files);if(files.length)await this.openFiles(files);}finally{this.file.value='';}}});
    const help = h('aside',{class:'script-help'},h('h2',{},'Tekton Script'),h('p',{},'Paste or open a single script, validate it, then Generate. Open or drop multiple .tks files to generate them together immediately. Each file is processed separately and placed beside the others. Existing objects are retained.'),h('pre',{},'BOX "Name" width depth height\nCYLINDER "Name" radius height\nCONE "Name" radius height\nSPHERE "Name" diameter\nWEDGE "Name" width depth height\nSHAPE catalogue-id "Name"\nSIZE width depth height\nPARAM key value\nEXTRUDE "Name" depth x1 y1 x2 y2 x3 y3 ...\nLOFT "Name" SMOOTH/LINEAR steps [X/Y/Z]\nPROFILE station x1 y1 x2 y2 ...\nENDLOFT\nBEND X/Y/Z angle\nHOLLOW wall [CLOSED/OPEN/TUBE] [resolution]\nMIRROR X/Y/Z\nFILLET TOP/BOTTOM/VERTICAL/ALL radius\nRIM "Name" X/Y/Z x y z thickness height clearance\nCONFORM "Target" X/Y/Z depth [RAISED/ENGRAVED/INLAID] [REVERSE]\nMOVE x y z\nROTATE x y z\nCOLOUR Blue or #RRGGBB\nHOLE / SOLID\nGROUP ALL ["Name"]\nBUNDLE ALL ["Name"]\nADJUST "Label" +Z min max initial "Part name" ...\n// Comment'),h('details',{},h('summary',{},'Native shape IDs'),h('pre',{},CATALOG.filter(e=>!e.special&&!e.starter&&!e.node).map(e=>e.id+' — '+e.name+'\n  '+(KINDS[e.kind]?.params||[]).map(p=>p.key+': '+(p.type==='range'?p.min+'..'+p.max:p.options?.join('/')||p.type)).join(', ')).join('\n'))),h('p',{},'Dimensions in mm; angles in degrees. EXTRUDE closes a simple XY polygon automatically and centres its outline; MOVE sets its placement. Double-click the resulting sketch to edit its points. MOVE sets the XY centre and base Z before rotation. ROTATE uses the base-centre pivot. Commands affect the last object. Set dimensions and transforms before modelling operations; one operation per shape. Bend, Hollow and Fillet convert to mesh. Mirror flips about the world bounds centre. Fillet selectors use world axes. Rim creates a separate object from a wall point in world coordinates. Hollow openings follow world Z. CONFORM projects flat artwork onto a uniquely named earlier solid in this script; axis is world X/Y/Z, depth in mm, default RAISED. REVERSE flips the automatic facing direction. INLAID replaces the target with a recessed version. GROUP ALL combines only objects created in this script. Optional names go in double quotes; omit the brackets. Ungroup in 3D Design to edit the original parts.'));
    help.append(h('h3',{},'Validation rules and limits'),h('pre',{},SCRIPT_RULES));
    const copyReference = button({label:'Copy Reference',onClick:()=>this.copyText([...help.querySelectorAll('h2,h3,p,pre,summary')].map(el=>el.textContent).join('\n\n'))});
    help.insertBefore(copyReference,help.children[1]);
    root.append(h('div',{class:'script-toolbar'},button({label:'Open',onClick:()=>this.file.click()}),button({label:'Save',onClick:()=>this.save()}),button({label:'Clear',onClick:()=>{this.editor.value='';this.status.textContent='Editor cleared.';}}),button({label:'Example',onClick:()=>{this.editor.value=example;}}),button({label:'Validate',onClick:()=>this.validate()}),button({label:'Generate',cls:'btn-primary',onClick:()=>this.generate()}),this.file),h('div',{class:'script-body'},this.editor,help),h('div',{class:'script-status-row'},this.status,button({label:'Copy Errors',title:'Copy current validation or generation status',onClick:()=>this.copyText(this.status.textContent)})));
  }
  async copyText(text){
    try { await navigator.clipboard.writeText(text); toast('Copied to clipboard.'); }
    catch { const field=h('textarea',{value:text,style:{position:'fixed',left:'0',top:'0',opacity:'0'}}); document.body.append(field); field.select(); try { if(!document.execCommand('copy'))throw Error('Copy unavailable'); toast('Copied to clipboard.'); } catch { toast('Clipboard unavailable. Select the text and press Ctrl+C.','warn'); } finally { field.remove(); } }
  }
  async openFiles(files){
    if(!files.length)return;
    if(this.loading||this.generating){toast('A script operation is already running.','warn');return;}
    if(!files.every(isScriptFile)){toast('Drop scripts separately from model files.','warn');return;}
    if(files.length===1){
      if(await this.openFile(files[0]))this.app.setViewMode('script');
    }else await this.generateBatch(files);
  }
  async generateBatch(files){
    if(this.loading||this.generating)return;
    const ed=this.app.editor, designId=this.app.designId, doc=ed.doc;
    if(!designId||ed.busy||ed.editing||this.app.meshMode?.active){
      toast('Open a design and finish group editing or active operations first.','warn');return;
    }
    this.generating=true;
    const active=()=>ed===this.app.editor && designId===this.app.designId && doc===ed.doc &&
      !ed.busy && !ed.editing && !this.app.meshMode?.active && this.app.viewMode==='script';
    const stopped=()=>{this.status.textContent='Batch stopped: active design or workspace changed. Nothing imported.';toast(this.status.textContent,'warn');};
    const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
    try{
      this.app.setViewMode('script');
      const prepared=await prepareScriptBatch(files,{
        parse:text=>parseScript(text,CATALOG,KINDS),count:countScriptObjects,maxBytes:MAX_SCRIPT_BYTES,active,
        progress:(i,n,name)=>{this.status.textContent=`Reading ${i}/${n}: ${name}`;}
      });
      if(!prepared||!active()){stopped();return;}
      if(prepared.count>WARN_OBJECTS && !(await confirmDialog('Large script batch',`Generate ${prepared.count} objects from ${prepared.ready.length} scripts? This may take a while.`,'Generate',false))){
        this.status.textContent='Batch cancelled. Nothing imported.';return;
      }
      if(!active()){stopped();return;}
      const result=await buildScriptBatch(prepared,{
        build:specs=>{const nodes=buildNodes(specs);for(const n of nodes)if(!getGeometry(n).attributes.position.count)throw Error('A generated object is empty. Check the holes and dimensions.');return nodes;},
        bounds:nodes=>ed.bounds(nodes,true),active,pause,
        progress:(i,n,name)=>{this.status.textContent=`Generating ${i}/${n}: ${name}`;}
      });
      if(!result||!active()){stopped();return;}
      const {items,errors}=result;
      if(items.length){
        const nodes=arrangeScriptBatch(items,ed.bounds(doc.nodes,true));
        const counters=applyScriptNames(nodes,doc.groupNameCounters);
        this.app.setViewMode('design');
        doc.groupNameCounters=counters;
        ed.replaceNodes([],nodes);
      }
      const summary=`Imported ${items.length} of ${files.length} scripts.`+(errors.length?` ${errors.length} failed; see Script status for details.`:'');
      this.status.textContent=[summary,...errors, ...(items.length?['Undo in 3D Design removes this entire batch.']:[])].join('\n');
      toast(summary,errors.length?'warn':undefined,errors.length?7000:3000);
    }catch(error){this.status.textContent=error.message||String(error);toast(this.status.textContent,'warn');}
    finally{this.generating=false;}
  }
  async openFile(f){
    if(this.loading||this.generating)return false;
    this.loading=true;
    try{
      if(f.size>MAX_SCRIPT_BYTES)throw Error('Script file is too large.');
      const text=await f.text();
      if(this.editor.value!==this.savedText && !(await confirmDialog('Replace unsaved script?', 'The current script has unsaved changes.', 'Replace', true)))return false;
      this.editor.value=text;this.savedText=text;this.status.textContent='Opened '+f.name;return true;
    }catch(e){this.status.textContent=e.message;toast(e.message,'warn');return false;}
    finally{this.loading=false;}
  }
  save(){const url=URL.createObjectURL(new Blob([this.editor.value],{type:'text/plain'}));const a=h('a',{href:url,download:'Tekton-script.tks'});a.click();this.savedText=this.editor.value;setTimeout(()=>URL.revokeObjectURL(url),1000);}
  validate(){try{const specs=parseScript(this.editor.value,CATALOG,KINDS);this.status.textContent=`Valid script: ${countScriptObjects(specs)} total object(s), ${specs.length} top-level.`;return specs;}catch(e){this.status.textContent=e.message;return null;}}
  async generate(){if(this.generating||this.loading)return;this.generating=true;try{const specs=this.validate();if(!specs)return;const ed=this.app.editor;if(ed.busy||ed.editing||!this.app.designId){this.status.textContent='Open a design and finish any group editing or active operation first.';return;}const count=countScriptObjects(specs); const designId=this.app.designId; if(count>WARN_OBJECTS && !(await confirmDialog("Large script", `Generate ${count} objects? This may take a while and temporarily freeze Tekton.`, "Generate", false)))return; if(ed!==this.app.editor || designId!==this.app.designId || ed.busy || ed.editing){this.status.textContent="Active design changed or is busy. Generate again.";return;}try{const nodes=buildNodes(specs);for(const n of nodes){if(!getGeometry(n).attributes.position.count)throw Error('A generated object is empty. Check the holes and dimensions.');}const counters=applyScriptNames(nodes,ed.doc.groupNameCounters);this.app.setViewMode('design');ed.doc.groupNameCounters=counters;ed.replaceNodes([],nodes);toast(`Script generated ${nodes.length} object(s).`);this.status.textContent='Generated successfully. Undo in 3D Design removes this generation.';}catch(e){this.status.textContent=e.message;toast(e.message,'warn');}}finally{this.generating=false;}}
}
