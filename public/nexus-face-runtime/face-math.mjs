// NEXUS adult-demo only. YuNet output layout verified against Step 28.4.
// Detection boxes are not identity or liveness evidence.
export function iou(a,b){
 const l=Math.max(a.x,b.x),t=Math.max(a.y,b.y),r=Math.min(a.x+a.w,b.x+b.w),d=Math.min(a.y+a.h,b.y+b.h);
 const n=Math.max(0,r-l)*Math.max(0,d-t);return n/Math.max(1,a.w*a.h+b.w*b.h-n);
}
export function decodeYuNet(outputs,w,h,scale,originalW,originalH){
 const boxes=[];
 for(const stride of [8,16,32]){
  const cols=w/stride,rows=h/stride,n=cols*rows;
  const cls=outputs['cls_'+stride]?.data,obj=outputs['obj_'+stride]?.data,bb=outputs['bbox_'+stride]?.data;
  if(!cls||!obj||!bb||cls.length!==n||obj.length!==n||bb.length!==n*4)throw Error('Unexpected YuNet output shape.');
  for(let i=0;i<n;i++){
   const score=Math.sqrt(Math.max(0,Math.min(1,cls[i]))*Math.max(0,Math.min(1,obj[i])));
   if(!(score>=.68))continue;
   const cx=(i%cols+bb[i*4])*stride,cy=(Math.floor(i/cols)+bb[i*4+1])*stride;
   const bw=Math.exp(bb[i*4+2])*stride,bh=Math.exp(bb[i*4+3])*stride;
   if(![cx,cy,bw,bh].every(Number.isFinite)||bw<=12||bh<=12)continue;
   const x=Math.max(0,(cx-bw/2)/scale),y=Math.max(0,(cy-bh/2)/scale);
   const right=Math.min(originalW,(cx+bw/2)/scale),bottom=Math.min(originalH,(cy+bh/2)/scale);
   if(right-x>12&&bottom-y>12)boxes.push({x,y,w:right-x,h:bottom-y,score});
  }
 }
 boxes.sort((a,b)=>b.score-a.score);
 const kept=[];for(const b of boxes.slice(0,500)){if(kept.every(a=>iou(a,b)<.28))kept.push(b);if(kept.length===12)break}
 return kept;
}
export function choosePrimary(boxes,w,h){
 // Cloud demo is deliberately stricter: do not process bystanders.
 if(boxes.length!==1)throw Error(boxes.length?'Multiple faces in view. Frame only the consenting adult.':'No clear face detected.');
 const b=boxes[0],cx=(b.x+b.w/2)/w,cy=(b.y+b.h/2)/h;
 if(cx<.14||cx>.86||cy<.10||cy>.91||b.w<Math.max(45,w*.072)||b.h<Math.max(45,h*.072))throw Error('Face too small or off-center. Move closer.');
 return b;
}
export function normalize(v){
 if(v.length!==512||!Array.from(v).every(Number.isFinite))throw Error('Invalid FaceNet output.');
 const n=Math.sqrt(v.reduce((s,x)=>s+x*x,0));if(n<1e-8)throw Error('Empty face vector.');
 return Float32Array.from(v,x=>x/n);
}
export function distance(a,b){let dot=0;for(let i=0;i<512;i++)dot+=a[i]*b[i];return Math.max(0,1-dot)}
// Only same-session browser templates, never imported from the old local vault.
export function addSample(gallery,id,vector){
 const list=gallery.get(id)||[];
 if(list.length>=5)throw Error('Maximum five temporary samples. Clear to re-enroll.');
 const d=list.map(v=>distance(v,vector));
 if(d.some(x=>x<.001))throw Error('Nearly identical sample. Change pose slightly.');
 if(d.some(x=>x>.30))throw Error('Samples disagree. Check the person and restart enrollment.');
 gallery.set(id,[...list,vector]);return list.length+1;
}
export function candidate(gallery,probe){
 const ranking=[];
 for(const [id,rows] of gallery)if(rows.length>=2)ranking.push({id,d:Math.min(...rows.map(v=>distance(v,probe))),count:rows.length});
 ranking.sort((a,b)=>a.d-b.d);
 if(!ranking.length)return {reason:'Enroll at least two distinct samples for a consenting adult.'};
 if(ranking[0].d>.30)return {reason:'No reliable candidate. Staff review required.'};
 if(ranking.length>1&&ranking[1].d-ranking[0].d<.05)return {reason:'Ambiguous candidate. Staff review required.'};
 return {id:ranking[0].id,distance:ranking[0].d,samples:ranking[0].count};
}
