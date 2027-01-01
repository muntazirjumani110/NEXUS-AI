// PRIVATE NEXUS AI STAGING sender. Keep this script private; the scoped
// delivery key can only claim opted-in, linked parent notifications.
// No Gmail password, Supabase service-role key or recipient input required.
const BASE='https://iqmvemekkdwrelruiidx.supabase.co';
const PUBLIC_KEY='__PUBLISHABLE_KEY__';
const SCOPED_KEY='__WORKER_KEY__';
const PORTAL='https://step253-registration-preview.nexus-ai-smart-classroom.pages.dev/?mode=cloud';
function nexusRpc_(name,body) {
  const r=UrlFetchApp.fetch(BASE+'/rest/v1/rpc/'+name,{
    method:'post',contentType:'application/json',headers:{apikey:PUBLIC_KEY},
    payload:JSON.stringify(Object.assign({p_key:SCOPED_KEY},body||{})),muteHttpExceptions:true
  });
  if(r.getResponseCode()!==200)throw new Error('Email service request failed (HTTP '+r.getResponseCode()+')');
  return JSON.parse(r.getContentText());
}
function setupNexusEmail(){
  if(nexusRpc_('nexus_parent_email_worker_ready_v1')!==true)throw new Error('Install the matching staging SQL first.');
  // Request send-only Gmail permission, without reading inbox messages.
  const quota=MailApp.getRemainingDailyQuota();
  for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='sendNexusParentAlerts')ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('sendNexusParentAlerts').timeBased().everyMinutes(5).create();
  console.log('Connected. Five-minute trigger installed. Remaining daily recipient quota: '+quota+'. No email sent by setup.');
}
function sendNexusParentAlerts(){
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
  try{
    const max=Math.min(5,Math.max(0,MailApp.getRemainingDailyQuota()));
    for(let i=0;i<max;i++){
      const job=nexusRpc_('nexus_parent_email_claim_v1');
      if(job===null)break;
      if(!job||!['present','absent','late','result'].includes(job.kind)||typeof job.email!=='string'||
         !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(job.email)||!/^[0-9a-f-]{36}$/i.test(job.id))throw Error('Invalid delivery record; stopped safely.');
      if(nexusRpc_('nexus_parent_email_recheck_v1',{p_id:job.id})!==true){
        nexusRpc_('nexus_parent_email_finish_v1',{p_id:job.id,p_state:'cancelled'});continue;
      }
      const activity=job.kind==='result'?'A new exam result is available.':'A new attendance update ('+job.kind+') is available.';
      try{
        MailApp.sendEmail({to:job.email,subject:'NEXUS AI | New school update',
          body:activity+'\n\nSign in to your verified parent portal to view details:\n'+PORTAL+'\n\nManage email alerts in your Parent account.',name:'NEXUS AI'});
      }catch(e){
        // Do not retry an ambiguous send: avoid duplicate email.
        nexusRpc_('nexus_parent_email_finish_v1',{p_id:job.id,p_state:'failed'});continue;
      }
      nexusRpc_('nexus_parent_email_finish_v1',{p_id:job.id,p_state:'sent'});
    }
  }finally{lock.releaseLock();}
}
function stopNexusEmail(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='sendNexusParentAlerts')ScriptApp.deleteTrigger(t);console.log('Email trigger stopped.');}
