import * as THREE from 'three';
import { h, button, clear, toast } from '../ui/dom.js';
import { platform } from '../platform.js';
import { uid } from '../core/doc.js';
import { REFERENCE_PLANES, referenceSize, calibrateReference, changeReferencePlane, normaliseReference } from '../core/reference-images.mjs';

const rowStyle={display:'grid',gridTemplateColumns:'105px minmax(0,1fr)',alignItems:'center',gap:'8px',margin:'6px 0'};
const inputStyle={width:'100%',minWidth:0,boxSizing:'border-box'};
const basisYZ=new THREE.Matrix4().makeBasis(new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1),new THREE.Vector3(1,0,0));

export class ReferenceImages {
  constructor(app){
    this.app=app;this.ed=app.editor;this.viewport=app.viewport;this.entries=new Map();
    this.group=new THREE.Group();this.group.name='Reference image layer';this.viewport.scene.add(this.group);
    this.geometry=new THREE.PlaneGeometry(1,1);this.loader=new THREE.TextureLoader();
    this.points=[];this.selected=null;this.el=null;
    this.ed.on('doc',()=>this.sync());
    this.viewport.onRender(()=>this.syncVisibility());
    this.sync();
  }
  get refs(){return this.ed.doc.referenceImages||[];}
  canEdit(){return this.app.viewMode==='design'&&!this.ed.disabled&&!this.ed.busy&&!this.ed.editing&&!this.app.meshMode?.active&&!this.app.gizmo?.dragging&&this.ed.tool==='select'&&!this.ed.placing;}
  syncVisibility(){
    const visible=this.app.viewMode==='design'&&!this.app.meshMode?.active;
    if(this.group.visible!==visible){this.group.visible=visible;this.viewport.requestRender();}
    if(!visible&&this.el)this.close();
  }
  sync(){
    const refs=this.refs, doc=this.ed.doc;
    for(const [id,entry] of this.entries){
      if(!refs.some(r=>r.id===id&&r.data===entry.data)){
        this.group.remove(entry.mesh);entry.texture.dispose();entry.mesh.material.dispose();this.entries.delete(id);
      }
    }
    for(const r of refs){
      let e=this.entries.get(r.id);
      if(!e){
        const texture=this.loader.load(r.data,()=>{if(this.entries.get(r.id)?.texture===texture)this.viewport.requestRender();},undefined,()=>{if(this.entries.get(r.id)?.texture===texture)toast('Could not display reference image','error');});
        texture.colorSpace=THREE.SRGBColorSpace;
        const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,opacity:r.opacity,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
        const mesh=new THREE.Mesh(this.geometry,material);
        mesh.raycast=()=>{};mesh.name='Reference: '+r.name;this.group.add(mesh);
        e={mesh,texture,data:r.data};this.entries.set(r.id,e);
      }
      const m=e.mesh;m.position.fromArray(r.centre);m.scale.set(r.width,r.height,1);m.rotation.set(0,0,0);
      if(r.plane==='XZ')m.rotation.x=Math.PI/2;
      if(r.plane==='YZ')m.quaternion.setFromRotationMatrix(basisYZ);
      m.visible=!r.hidden;m.material.opacity=r.opacity;
    }
    if(doc!==this.lastDoc){this.selected=null;this.points=[];}
    if(this.el&&(refs!==this.lastRefs||doc!==this.lastDoc))this.renderPanel();
    this.lastRefs=refs;this.lastDoc=doc;this.syncVisibility();this.viewport.requestRender();
  }
  commit(next){
    if(!this.canEdit()){toast('Finish the active modelling operation first.','error');return false;}
    this.ed.doc.referenceImages=next;this.ed.history.endMovement();this.ed.commit();return true;
  }
  change(id,fn,allowLocked=false){
    const r=this.refs.find(x=>x.id===id);if(!r||(r.locked&&!allowLocked))return;
    try{const next=normaliseReference(fn(r));if(!next)throw Error('Invalid reference image settings.');this.commit(this.refs.map(x=>x.id===id?next:x));}
    catch(err){toast(err.message,'error');this.renderPanel();}
  }
  async add(){
    if(!this.canEdit())return;
    const doc=this.ed.doc;
    try{
      const files=await platform.openDialog({title:'Import reference images',filters:[{name:'Reference images',extensions:['png','jpg','jpeg']}],multi:true});
      const added=[];
      for(const f of files||[]){
        try{
          const type=/\.png$/i.test(f.name)?'image/png':/\.jpe?g$/i.test(f.name)?'image/jpeg':null;
          if(!type)throw Error('Use PNG or JPEG images.');
          if(f.data.byteLength>20*1024*1024)throw Error('Image exceeds the 20 MB limit.');
          const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read image.'));reader.readAsDataURL(new Blob([f.data],{type}));});
          const img=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Invalid image.'));im.src=data;});
          const max=Math.min(8192,this.viewport.renderer?.capabilities?.maxTextureSize||8192);
          if(img.naturalWidth>max||img.naturalHeight>max)throw Error('Image exceeds '+max+' pixels on one side.');
          const scale=100/Math.max(img.naturalWidth,img.naturalHeight);
          const r=normaliseReference({id:uid('ref'),name:f.name,data,plane:'XY',width:img.naturalWidth*scale,height:img.naturalHeight*scale,centre:[0,0,.03],opacity:.5});
          if(r)added.push(r);
        }catch(err){toast(f.name+': '+err.message,'error',4500);}
      }
      if(!added.length)return;
      if(this.ed.doc!==doc||!this.canEdit()){toast('Project changed or is busy; reference import cancelled.','error');return;}
      this.selected=added[added.length-1].id;this.points=[];this.commit([...this.refs,...added]);
    }catch(err){toast('Reference import failed: '+err.message,'error');}
  }
  togglePanel(){
    if(this.el){this.close();return;}if(!this.canEdit())return;
    this.el=h('div',{class:'modal',style:{position:'absolute',left:'20px',top:'20px',width:'300px',maxWidth:'calc(100% - 16px)',maxHeight:'calc(100% - 16px)',overflowY:'auto',boxSizing:'border-box',zIndex:35,pointerEvents:'auto',padding:'12px',background:'var(--panel, #20242d)',border:'1px solid var(--border, #444)',borderRadius:'8px'}});
    const header=h('div',{class:'row',style:{cursor:'move',justifyContent:'space-between'}},h('strong',{},'Reference Images'),button({icon:'close',title:'Close',onClick:()=>this.close()}));
    this.body=h('div',{});this.el.append(header,this.body);this.app.viewEl.append(this.el);
    const place=(x,y)=>{this.el.style.left=Math.max(0,Math.min(this.app.viewEl.clientWidth-this.el.offsetWidth,x))+'px';this.el.style.top=Math.max(0,Math.min(this.app.viewEl.clientHeight-this.el.offsetHeight,y))+'px';};
    header.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;header.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;header.onpointermove=m=>place(m.clientX-x,m.clientY-y);header.onpointerup=header.onpointercancel=()=>{header.onpointermove=null;};});
    this.el.addEventListener('pointerdown',e=>e.stopPropagation());this.el.addEventListener('wheel',e=>e.stopPropagation());
    this.app.btn.referenceImages.classList.add('active');this.renderPanel();
  }
  close(){this.el?.remove();this.el=null;this.body=null;this.points=[];this.app.btn.referenceImages?.classList.remove('active');}
  renderPanel(){
    if(!this.body)return;clear(this.body);
    this.body.append(button({label:'Add image(s)…',icon:'import',cls:'btn-primary',onClick:()=>this.add()}));
    let r=this.refs.find(x=>x.id===this.selected);
    if(!r){r=this.refs[0];this.selected=r?.id;this.points=[];}
    if(!r){this.body.append(h('p',{class:'insp-note'},'Add a PNG or JPEG to use as a non-printing reference.'));return;}
    const id=r.id, field=(label,control)=>this.body.append(h('label',{style:rowStyle},h('span',{},label),control));
    const edit=fn=>this.change(id,fn);
    const selector=h('select',{style:inputStyle,onchange:e=>{this.selected=e.target.value;this.points=[];this.renderPanel();}});
    for(const x of this.refs)selector.append(h('option',{value:x.id},x.name+(x.hidden?' (hidden)':'')));
    selector.value=id;field('Image',selector);
    field('Name',h('input',{type:'text',style:inputStyle,value:r.name,disabled:r.locked,onchange:e=>edit(x=>({...x,name:e.target.value.trim()||x.name}))}));
    const plane=h('select',{style:inputStyle,disabled:r.locked,onchange:e=>edit(x=>changeReferencePlane(x,e.target.value))});
    for(const p of REFERENCE_PLANES)plane.append(h('option',{value:p},p));plane.value=r.plane;field('Plane',plane);
    const num=(label,value,fn,min=null)=>field(label,h('input',{type:'number',value:Number(value.toFixed(4)),min,step:'any',style:inputStyle,disabled:r.locked,onchange:e=>{const v=e.target.valueAsNumber;if(!Number.isFinite(v)){toast('Enter a valid number.','error');this.renderPanel();return;}edit(x=>fn(x,v));}}));
    num('Width (mm)',r.width,(x,v)=>referenceSize(x,'width',v),.0001);
    num('Height (mm)',r.height,(x,v)=>referenceSize(x,'height',v),.0001);
    const check=(label,value,fn,disabled=false)=>this.body.append(h('label',{style:{display:'flex',gap:'8px',alignItems:'center',margin:'6px 0'}},h('input',{type:'checkbox',checked:value,disabled,onchange:e=>fn(e.target.checked)}),label));
    check('Keep aspect ratio',r.keepAspect,v=>edit(x=>({...x,keepAspect:v})),r.locked);
    for(const [i,a] of ['X','Y','Z'].entries())num(a+' centre (mm)',r.centre[i],(x,v)=>({...x,centre:x.centre.map((n,j)=>j===i?v:n)}));
    const opacity=h('input',{type:'range',min:0,max:100,step:1,value:Math.round(r.opacity*100),disabled:r.locked,style:inputStyle,onchange:e=>edit(x=>({...x,opacity:+e.target.value/100}))});
    field('Opacity',opacity);
    check('Hide image',r.hidden,v=>this.change(id,x=>({...x,hidden:v}),true));
    check('Lock image',r.locked,v=>this.change(id,x=>({...x,locked:v}),true));
    this.body.append(h('hr',{}),h('strong',{},'Calibrate scale'));
    const preview=h('div',{style:{position:'relative',display:'inline-block',maxWidth:'100%',marginTop:'6px',lineHeight:0}});
    const img=h('img',{src:r.data,alt:r.name,draggable:false,style:{display:'block',maxWidth:'100%',maxHeight:'165px',width:'auto',height:'auto',cursor:r.locked?'default':'crosshair'}});
    const distance=h('input',{type:'number',min:.0001,step:'any',placeholder:'Known distance (mm)',style:inputStyle,disabled:r.locked});
    const apply=button({label:'Apply scale',onClick:()=>{if(this.points.length!==2||r.locked)return;const p=[...this.points];this.change(id,x=>calibrateReference(x,p[0],p[1],distance.valueAsNumber));}});
    const markers=h('div',{style:{position:'absolute',inset:0,pointerEvents:'none'}});
    const paint=()=>{clear(markers);this.points.forEach(([x,y],i)=>markers.append(h('span',{style:{position:'absolute',left:(x*100)+'%',top:(y*100)+'%',transform:'translate(-50%,-50%)',background:'#ffba35',color:'#111',border:'1px solid #111',borderRadius:'50%',width:'17px',height:'17px',lineHeight:'15px',fontSize:'11px',fontWeight:'bold',textAlign:'center'}},i+1)));apply.disabled=r.locked||this.points.length!==2;};
    img.addEventListener('click',e=>{if(r.locked)return;const b=img.getBoundingClientRect();if(!b.width||!b.height)return;if(this.points.length===2)this.points=[];this.points.push([Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))]);paint();});
    preview.append(img,markers);paint();
    this.body.append(h('div',{class:'insp-note'},'Click two points on the image, then enter their real distance.'),preview,h('div',{style:{display:'flex',gap:'6px',margin:'7px 0'}},distance,apply));
    const remove=button({label:'Remove image',icon:'delete',onClick:()=>{if(r.locked)return;this.points=[];this.commit(this.refs.filter(x=>x.id!==id));}});remove.disabled=r.locked;this.body.append(remove);
  }
}
