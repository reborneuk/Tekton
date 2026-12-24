// A bounded, geometry-tested recommendation; validity is not necessarily monotonic.
export async function findTextureRepeat(start, test, {cancelled=()=>false,onTrial=()=>{},maxTrials=14}={}){
  const min=1,max=1000; // tenths of a millimetre
  const ticks=x=>Math.max(min,Math.min(max,Math.round(x*10)));
  let trials=0,best=null,failed=null;
  const checked=new Map();
  const attempt=async n=>{
    if(cancelled()||trials>=maxTrials)return null;
    if(checked.has(n))return checked.get(n);
    trials++;onTrial(n/10,trials);
    // Let progress paint and permit cancellation between full geometry tests.
    await new Promise(resolve=>setTimeout(resolve,20));
    if(cancelled())return null;
    const ok=!!(await test(n/10));
    if(cancelled())return null;
    checked.set(n,ok);
    if(ok&&(best===null||n<best))best=n;
    return ok;
  };
  if(!Number.isFinite(start)||start<.1||start>100)return {size:null,trials:0,cancelled:false};
  let n=ticks(start),ok=await attempt(n);
  if(ok===false){
    failed=n;
    // Search up from the failed value. Larger repeats are often less severe,
    // but still need an actual solid/triangle intersection check.
    while(n<max&&trials<maxTrials&&!cancelled()){
      n=Math.min(max,Math.max(n+5,Math.ceil(n*1.65)));
      ok=await attempt(n);
      if(ok||ok===null)break;
      failed=n;
    }
  }else if(ok===true){
    // If the current setting works, look for smaller useful repeats.
    while(n>min&&trials<maxTrials&&!cancelled()){
      n=Math.max(min,Math.min(n-1,Math.floor(n/1.65)));
      ok=await attempt(n);
      if(ok===false){failed=n;break;}
      if(ok===null)break;
    }
  }
  // Refine the locally bracketed interval, not a claim of a global minimum.
  if(best!==null&&failed!==null&&failed<best){
    while(best-failed>1&&trials<maxTrials&&!cancelled()){
      n=Math.floor((best+failed)/2);ok=await attempt(n);
      if(ok===null)break;
      if(!ok)failed=n;
    }
  }
  return {size:best===null?null:best/10,trials,cancelled:cancelled()};
}
