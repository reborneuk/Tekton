// Local Iris bridge. No network or shell commands: use a user-chosen folder.
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
function irisColours(folder){
  if(!folder)throw Error('Choose the Iris folder first.');
  const live=path.join(folder,'Iris_spools.json');
  const source=fs.existsSync(live)?live:path.join(folder,'Iris_settings.json');
  const d=JSON.parse(fs.readFileSync(source,'utf8'));
  if(!Array.isArray(d.library)||!Array.isArray(d.slots)||d.slots.length!==4)throw Error('Iris spool settings are invalid.');
  const valid=c=>c&&typeof c.hex==='string'&&/^#[0-9a-f]{6}$/i.test(c.hex);
  const colour=c=>({name:String(c.name||'Colour'),hex:c.hex.toUpperCase()});
  const spools=d.slots.map((i,n)=>{
    if(i===null)return null;
    const c=Number.isInteger(i)&&d.library[i];
    if(!valid(c))throw Error('Invalid Iris spool '+(n+1));
    return colour(c);
  });
  return {spools,library:d.library.filter(valid).map(colour)};
}
function irisSpools(folder){return irisColours(folder).spools;}
function irisScript(folder){
  if(!folder)throw Error('Choose the Iris folder first.');
  const candidates=fs.readdirSync(folder).map(name=>({name,match:/^Iris_V1_(\d+)\.py$/i.exec(name)})).filter(x=>x.match&&Number(x.match[1])>=148).sort((a,b)=>Number(b.match[1])-Number(a.match[1]));
  if(!candidates.length)throw Error('Install Iris v1.148 or newer in this folder first.');
  return path.join(folder,candidates[0].name);
}
function launchIris(script,file,{spawnFn=spawn,platform=process.platform}={}){
  return new Promise((resolve,reject)=>{
    const command=platform==='win32'?'py':'python3';
    const child=spawnFn(command,[script,'--from-tekton',file],{cwd:path.dirname(script),detached:true,stdio:'ignore',windowsHide:true});
    child.once('error',reject);child.once('spawn',()=>{child.unref();resolve();});
  });
}
module.exports={irisSpools,irisColours,irisScript,launchIris};
