// Supervised camera workflow. This function performs no recognition, and uses
// the existing authorized QR preview and confirm endpoints without bypassing them.
export function createLiveQrGate({holdMs=1500}={}){
 let previous='',lastSeen=0;
 return (token,now)=>{
  if(!token){if(now-lastSeen>=holdMs)previous='';return false}
  if(token===previous){lastSeen=now;return false}
  previous=token;lastSeen=now;return true;
 };
}
export async function processSupervisedQr({session,token,isActive,preview,confirm}){
 if(!isActive())return {outcome:'cancelled'};
 const row=await preview(session,token);
 if(!isActive())return {outcome:'cancelled'};
 if(row.existing_status)return {outcome:'duplicate',row,result:{outcome:'duplicate',date:row.date,existing_status:row.existing_status,existing_method:row.existing_method}};
 // Server still checks class, current card, role, immutable date and duplicates.
 const result=await confirm(session,token);
 return {outcome:result.outcome,row,result};
}

export async function processSupervisedQrFast({session,token,isActive,fast,preview,confirm}){
 if(!isActive())return {outcome:'cancelled'};
 const r=await fast(session,token);
 if(r!==null)return r;
 if(!isActive())return {outcome:'cancelled'};
 return processSupervisedQr({session,token,isActive,preview,confirm});
}
