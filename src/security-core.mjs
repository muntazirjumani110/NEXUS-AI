export const SECURITY_LABELS={
 duplicate_attendance:'Duplicate attendance blocked',
 qr_unavailable:'QR card unavailable or replaced',
 qr_access_denied:'QR access denied',
 staff_camera_review:'Staff-reported camera review issue'
};
export function validSecurityResponse(x){
 return x&&[x.total,x.pending,x.resolved].every(n=>Number.isSafeInteger(n)&&n>=0)&&x.total===x.pending+x.resolved&&
 Array.isArray(x.alerts)&&x.alerts.length<=100&&x.alerts.every(e=>typeof e.event_id==='string'&&/^\d+$/.test(e.event_id)&&Object.hasOwn(SECURITY_LABELS,e.kind)&&typeof e.source==='string'&&Number.isFinite(Date.parse(e.created_at))&&(e.resolved_at===null||Number.isFinite(Date.parse(e.resolved_at))))&&
 Array.isArray(x.audit)&&x.audit.length<=100&&x.audit.every(e=>typeof e.event_type==='string'&&/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(e.event_type))&&
 Array.isArray(x.attendance)&&x.attendance.length<=100;
}
export function explainEvent(kind){
 switch(kind){
  case 'duplicate_attendance':return 'The original attendance record was retained. This may be an accidental repeat, not evidence of fraud.';
  case 'qr_unavailable':return 'The server could not accept the card. It may have been replaced or unavailable. No QR token is stored.';
  case 'qr_access_denied':return 'The logged-in staff account was not authorized to use this card. No student identity is shown.';
  case 'staff_camera_review':return 'A staff member reported a camera review issue. No image, identity, or biometric inference was recorded.';
  default:return 'Review this event.';
 }
}
export const humanLabel=v=>String(v||'').replaceAll('_',' ').replace(/^./,x=>x.toUpperCase());
