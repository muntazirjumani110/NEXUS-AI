// Local QR image decoding. Preserve the original 64-character NEXUS token format.
export const validLiveToken=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v.trim());
export function scanRegions(width,height){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)return [];
 const side=Math.floor(Math.min(width,height)*.82);
 // Full scene first, then higher-detail square aligned with the on-screen guide.
 return [{x:0,y:0,w:width,h:height,max:1280},
  {x:Math.floor((width-side)/2),y:Math.floor((height-side)/2),w:side,h:side,max:1200}].filter(r=>r.w>0&&r.h>0);
}
export function decodeLiveFrame(video,canvas,decode,phase){
 const regions=scanRegions(video.videoWidth,video.videoHeight);
 if(!regions.length)return null;
 const r=regions[phase%regions.length], ratio=Math.min(1,r.max/Math.max(r.w,r.h));
 const w=Math.max(1,Math.round(r.w*ratio)),h=Math.max(1,Math.round(r.h*ratio));
 if(canvas.width!==w)canvas.width=w;
 if(canvas.height!==h)canvas.height=h;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)throw Error('Camera image decoder unavailable.');
 ctx.drawImage(video,r.x,r.y,r.w,r.h,0,0,w,h);
 const pixels=ctx.getImageData(0,0,w,h);
 const result=decode(pixels.data,w,h,{inversionAttempts:'attemptBoth'})?.data;
 return validLiveToken(result)?result.trim():null;
}
