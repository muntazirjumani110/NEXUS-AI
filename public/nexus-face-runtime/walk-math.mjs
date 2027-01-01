// Browser research pipeline; all vectors are session-only, no cross-model reuse.
const strides=[8,16,32], scores=['448','471','494'],boxes=['451','474','497'],points=['454','477','500'];
function iou(a,b){const w=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)),h=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));return w*h/(a.w*a.h+b.w*b.h-w*h||1)}
export function decode(out,scale,W,H){
 const rows=[];
 for(let k=0;k<3;k++){
  const s=strides[k],cols=480/s,n=cols*cols*2,sc=out[scores[k]]?.data,bb=out[boxes[k]]?.data,pt=out[points[k]]?.data;
  if(sc?.length!==n||bb?.length!==n*4||pt?.length!==n*10)throw Error('Unexpected SCRFD output shapes.');
  for(let i=0;i<n;i++){
   const score=sc[i];if(!(score>=.32))continue;
   const j=Math.floor(i/2),cx=(j%cols)*s,cy=Math.floor(j/cols)*s;
   const x=Math.max(0,(cx-bb[4*i]*s)/scale),y=Math.max(0,(cy-bb[4*i+1]*s)/scale);
   const r=Math.min(W,(cx+bb[4*i+2]*s)/scale),b=Math.min(H,(cy+bb[4*i+3]*s)/scale);
   const lm=Array.from({length:5},(_,p)=>[(cx+pt[10*i+2*p]*s)/scale,(cy+pt[10*i+2*p+1]*s)/scale]);
   if(![x,y,r,b,...lm.flat()].every(Number.isFinite)||r-x<12||b-y<12)continue;
   rows.push({x,y,w:r-x,h:b-y,score,lm});
  }
 }
 const kept=[];for(const b of rows.sort((a,b)=>b.score-a.score).slice(0,1000))if(kept.every(a=>iou(a,b)<.4)){kept.push(b);if(kept.length===16)break}
 return kept;
}
// Similarity transform of SCRFD five landmarks into the ArcFace 112x112 template.
const template=[[38.2946,51.6963],[73.5318,51.5014],[56.0252,71.7366],[41.5493,92.3655],[70.7299,92.2041]];
export function align(src){
 if(src.length!==5)throw Error('Five landmarks required');
 const mean=v=>v.reduce((s,p)=>[s[0]+p[0]/5,s[1]+p[1]/5],[0,0]);
 const [mx,my]=mean(src),[ux,uy]=mean(template);let a=0,b=0,d=0;
 for(let i=0;i<5;i++){const x=src[i][0]-mx,y=src[i][1]-my,u=template[i][0]-ux,v=template[i][1]-uy;a+=x*u+y*v;b+=x*v-y*u;d+=x*x+y*y}
 if(d<10||!Number.isFinite(d))throw Error('Invalid landmarks');
 a/=d;b/=d;return [a,b,-b,a,ux-a*mx+b*my,uy-b*mx-a*my];
}
export function unit(v){if(v.length!==512||!Array.from(v).every(Number.isFinite))throw Error('Invalid ArcFace output');const n=Math.hypot(...v);if(n<1e-7)throw Error('Empty ArcFace embedding');return Float32Array.from(v,x=>x/n)}
export function sim(a,b){let v=0;for(let i=0;i<512;i++)v+=a[i]*b[i];return v}
function center(rows){let v=new Float32Array(512);for(const r of rows)for(let j=0;j<512;j++)v[j]+=r[j];return unit(v)}
export function add(gallery,id,v){
 const prev=gallery.get(id)||[];
 if(prev.length>=5)throw Error('Maximum five samples.');
 if(prev.some(x=>sim(x,v)>.999))throw Error('Nearly identical sample; change pose slightly.');
 if(prev.some(x=>sim(x,v)<.46))throw Error('Inconsistent samples; verify adult and lighting.');
 const next=[...prev,v],c=center(next);
 for(const [other,rows] of gallery)if(other!==id&&sim(c,center(rows))>=.52)throw Error('Possible duplicate enrollment. Verify records independently.');
 gallery.set(id,next);return next.length;
}
export function match(gallery,v){
 const rank=[...gallery].filter(([,r])=>r.length>=2).map(([id,r])=>({id,score:sim(center(r),v)})).sort((a,b)=>b.score-a.score);
 if(!rank.length||rank[0].score<.50)return {reason:'No candidate'};
 if(rank.length>1&&rank[0].score-rank[1].score<.10)return {reason:'Ambiguous'};
 return rank[0];
}
