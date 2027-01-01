// Read and mark only notifications authorized by Supabase; never accept a client recipient ID.
import {cloudRequest} from './cloud-api.js';
const KINDS=['present','absent','late','result'];
async function rpc(session,name,body={},request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const response=await request('/rest/v1/rpc/'+name,{token:session.token,method:'POST',body});
 if(!response.ok)throw Error('Notification access unavailable (HTTP '+response.status+'). Refresh or sign in again.');
 return response.data;
}
export async function readNotificationInbox(session,request=cloudRequest){
 const value=await rpc(session,'nexus_parent_notification_inbox',{},request);
 if(!Array.isArray(value?.notifications)||value.notifications.length>100||!Number.isSafeInteger(value.unread_count)||value.unread_count<0||
    !value.notifications.every(n=>typeof n.notification_id==='string'&&typeof n.student_id==='string'&&KINDS.includes(n.kind)&&typeof n.message==='string'&&Number.isFinite(Date.parse(n.created_at))&&(n.read_at===null||Number.isFinite(Date.parse(n.read_at)))))
   throw Error('Invalid notification response. Refresh to retry.');
 return value;
}
export async function markNotificationRead(session,id,request=cloudRequest){
 if(typeof id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw Error('Choose a valid notification.');
 const value=await rpc(session,'nexus_parent_mark_notification_read',{p_notification_id:id},request);
 if(value?.status!=='read'||value.notification_id!==id||!Number.isFinite(Date.parse(value.read_at)))throw Error('Read status unavailable. Refresh before retrying.');
 return value;
}
export async function markAllNotificationsRead(session,request=cloudRequest){
 const value=await rpc(session,'nexus_parent_mark_all_notifications_read',{},request);
 if(value?.status!=='read'||!Number.isSafeInteger(value.updated_count)||value.updated_count<0)throw Error('Read status unavailable. Refresh before retrying.');
 return value;
}
