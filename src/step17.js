// Local demo only. No raw pixels are persisted. Motion cannot prove identity.
export function startGuard(box, strict, direction, now=performance.now()){
  return {box,strict,direction,now,frames:0,moved:false,returned:false,history:[],repeat:0,changes:0};
}
export function observe(g,box,signature){
  if(!box||!g.box||!signature?.length){g.error='Missing face or preview';return}
  const x=(box.x+box.width/2-g.box.x-g.box.width/2)/g.box.width;
  const y=(box.y+box.height/2-g.box.y-g.box.height/2)/g.box.height;
  if(!Number.isFinite(x+y)||Math.abs(x)>.85||Math.abs(y)>.85){
    g.error='Face left tracking area';return;
  }
  g.frames++;
  if(y*g.direction>.12)g.moved=true;
  if(g.moved&&Math.abs(y)<.075)g.returned=true;
  // Look for a frozen or exactly looping sequence in the face region.
  const prev=g.history.at(-1);
  if(prev){
    let diff=0;
    for(let i=0;i<signature.length;i++)diff+=Math.abs(signature[i]-prev[i]);
    if(diff/signature.length>=1)g.changes++;
    if(g.history.some(old=>signature.every((v,i)=>v===old[i])))g.repeat++;
  }
  g.history.push(signature);
  if(g.history.length>16)g.history.shift();
}
export function concern(g,now=performance.now()){
  if(!g||now-g.now>12000)return 'Scan expired';
  if(g.error)return g.error;
  if(g.frames<2)return 'Insufficient preview frames';
  if(g.repeat>=2||!g.changes)return 'Frozen or repeated face frames';
  if(g.strict&&!g.returned)return 'Random movement incomplete';
  return '';
}
