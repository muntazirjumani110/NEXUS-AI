// NEXUS AI Step 20.3: Local browser -> private verified-recipient Gmail worker.
// Roman Urdu: saveData pehle complete hota hai; SMTP background mein chalta hai.
// Only explicitly enabled verified demo mailboxes. No names, marks, photos, phone numbers in payload.
const BASE = 'http://127.0.0.1:8021';
const ORIGIN = 'http://localhost:5173';
const CONFIG = 'nexus-step20-email-session-v1';
const PENDING = 'nexus-step20-email-pending-v1';
const APP = 'nexus-ai-demo-v1';
const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,90}$/.test(value);
const email = value => String(value || '').trim().toLowerCase();
// Worker remains the authority for the allowed recipients. Browser cache is not an authorization boundary.
const addresses = (mailbox, list) => [...new Set([email(mailbox),...(Array.isArray(list)?list.map(email):[])].filter(Boolean))];
const activeStudent = u => u?.role === 'student' && (!u.status || u.status === 'active');
const activeParent = u => u?.role === 'parent' && !['disabled','rejected','pending'].includes(u.status);

function readSession(key, fallback) {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') ?? fallback; }
  catch { return fallback; }
}
function getConfig() {
  if (typeof window === 'undefined' || window.location.origin !== ORIGIN) return null;
  const c = readSession(CONFIG, null);
  return c?.key && c?.mailbox && ['gmail','dry-run'].includes(c.mode) ? c : null;
}
export function isEmailDemoLinked() { return Boolean(getConfig()); }
export function emailDemoConfig() {
  const c = getConfig();
  return c ? {mailbox:c.mailbox, mode:c.mode, recipients:addresses(c.mailbox,c.recipients)} : null;
}
function getPending() {
  const events = readSession(PENDING, []);
  return Array.isArray(events) ? events : [];
}
function setPending(events) { sessionStorage.setItem(PENDING, JSON.stringify(events)); }
let notice = '';
let flushing = false;
let deferred = false;
export function emailClientStatus() { return {pending:getPending().length, notice}; }

// Manual and both face recognition modes share the saved attendance records.
// Ignore pre-existing history, reset fixtures, unapproved records and review flags.
export function collectEmailEvents(previous, next, mailbox, verifiedRecipients=[]) {
  const allowed = new Set(addresses(mailbox,verifiedRecipients));
  const before = previous || {};
  const users = new Map((next.users || []).map(u => [u.id,u]));
  const addressFor = row => {
    const student = users.get(row.studentId);
    if (!activeStudent(student) || !safeId(student.id)) return '';
    const parent = users.get(student.parentId);
    if (!activeParent(parent)) return '';
    const address = email(parent.notificationEmail);
    // Do not silently route a conflicting signup proposal; Admin must correct linked contact first.
    const proposal=email(student.parentEmail);
    if(proposal&&proposal!==address)return '';
    return address && allowed.has(address) ? address : '';
  };
  const oldAtt = new Set((before.attendance || []).map(a => a.studentId+':'+a.date));
  const oldResults = new Set((before.results || []).map(r => r.studentId+':'+r.examId));
  const out = [];
  for (const row of next.attendance || []) {
    const pair = row.studentId+':'+row.date;
    if (oldAtt.has(pair) || row.source !== 'step16_local_demo' || !safeId(row.id) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !['present','absent','late'].includes(row.status)) continue;
    const address = addressFor(row);
    if (!address) continue;
    oldAtt.add(pair);
    out.push({eventKey:'event:attendance:'+pair,kind:row.status,parentEmail:address,recordId:row.id,studentId:row.studentId});
  }
  for (const row of next.results || []) {
    const pair = row.studentId+':'+row.examId;
    // Existing exam submission creates r_... ID; bundled demo results are not sent.
    if (oldResults.has(pair) || !safeId(row.id) || !row.id.startsWith('r_') || !safeId(row.examId) ||
        !Number.isFinite(row.percentage) || !row.submittedAt) continue;
    const address = addressFor(row);
    const published = (next.exams || []).some(x => x.id === row.examId && x.status === 'published');
    if (!address || !published) continue;
    oldResults.add(pair);
    out.push({eventKey:'event:result:'+pair,kind:'result',parentEmail:address,recordId:row.id,studentId:row.studentId});
  }
  return out;
}

export function captureEmailChanges(previous, next, expected) {
  const c = getConfig();
  if (!c || (expected && (expected.mailbox!==c.mailbox || expected.mode!==c.mode))) return;
  try {
    const currentAddresses=addresses(c.mailbox,c.recipients);
    const atSave=expected?new Set(addresses(expected.mailbox,expected.recipients)):new Set(currentAddresses);
    const recipients=currentAddresses.filter(a=>atSave.has(a));
    const events = collectEmailEvents(previous, next, c.mailbox,recipients);
    if (!events.length) return;
    const pending = getPending();
    const seen = new Set(pending.map(x => x.eventKey));
    for (const event of events) {
      if (seen.has(event.eventKey)) continue;
      if (pending.length >= 100) { notice = 'Browser queue full; some demo events were not queued.'; break; }
      pending.push(event);
      seen.add(event.eventKey);
    }
    setPending(pending);
    scheduleFlush();
  } catch {
    // Notification errors must never change whether attendance/results were saved.
    notice = 'Email event could not be queued. Attendance and results are unchanged.';
  }
}

async function request(key, path, body) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),5000);
  try {
    const response = await fetch(BASE+path,{
      method:body===undefined?'GET':'POST',
      headers:{'X-Nexus-Email-Key':key,...(body===undefined?{}:{'Content-Type':'application/json'})},
      ...(body===undefined?{}:{body:JSON.stringify(body)}),
      credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal
    });
    let json;
    try { json = await response.json(); } catch { json = {}; }
    return {ok:response.ok,status:response.status,json};
  } finally { clearTimeout(timer); }
}
export async function connectEmailDemo(key) {
  if (window.location.origin!==ORIGIN) throw Error('Use your private localhost Step184 browser on the laptop.');
  const clean = key.trim();
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(clean)) throw Error('Paste the private email key printed by the email worker.');
  const response = await request(clean,'/status');
  if (!response.ok || !response.json.mailbox) throw Error(response.json.error || 'Could not connect to the email worker.');
  if(response.json.recipientMode!=='verified-demo')throw Error('Restart the Step 20.3 email worker first.');
  const old = getConfig();
  const mailbox = email(response.json.mailbox), mode = response.json.mode;
  if (!old || old.mailbox !== mailbox || old.mode !== mode) setPending([]);
  const recipients=addresses(mailbox,response.json.verifiedRecipients);
  sessionStorage.setItem(CONFIG, JSON.stringify({key:clean,mailbox,mode,recipients}));
  notice = 'Connected. New matching demo records can notify enabled and verified mailboxes.';
  scheduleFlush();
  return response.json;
}
export function disconnectEmailDemo() {
  sessionStorage.removeItem(CONFIG);
  sessionStorage.removeItem(PENDING);
  notice = 'Disconnected. Previously accepted server emails may still finish.';
}
export async function getEmailStatus() {
  const c = getConfig();
  if (!c) return null;
  const result = await request(c.key,'/status');
  if (!result.ok) throw Error(result.json.error || 'Email service unavailable.');
  if(result.json.recipientMode!=='verified-demo')throw Error('Restart the Step 20.3 email worker.');
  const recipients=addresses(c.mailbox,result.json.verifiedRecipients);
  if(getConfig()?.key===c.key)sessionStorage.setItem(CONFIG,JSON.stringify({...c,recipients}));
  return result.json;
}
export async function sendEmailTest() {
  const c = getConfig();
  if (!c) throw Error('Connect the email worker first.');
  const result = await request(c.key,'/test',{});
  if (!result.ok) throw Error(result.json.error || 'Could not queue test email.');
  return result.json;
}
function eventStillExists(event, c) {
  // Undo/reset before server acceptance should cancel the browser's unsent event.
  // Once accepted or sent, the original email cannot be recalled.
  try {
    const data = JSON.parse(localStorage.getItem(APP) || '{}');
    const student = (data.users || []).find(x => x.id === event.studentId);
    const parent = (data.users || []).find(x => x.id === student?.parentId);
    if (!activeStudent(student) || !activeParent(parent)) return false;
    const address=email(parent.notificationEmail), proposal=email(student.parentEmail);
    if(!addresses(c.mailbox,c.recipients).includes(address) || address!==event.parentEmail || (proposal&&proposal!==address))return false;
    const records = event.kind === 'result' ? data.results : data.attendance;
    return (records || []).some(x => x.id === event.recordId && x.studentId === event.studentId &&
      (event.kind === 'result' || x.status === event.kind));
  } catch { return false; }
}
function removePending(eventKey, c) {
  if (getConfig()?.key===c.key) setPending(getPending().filter(x => x.eventKey!==eventKey));
}
async function flushPending() {
  const c = getConfig();
  if (!c || flushing) return;
  flushing = true;
  try {
    // Limit each batch so the demo dashboard remains responsive.
    for (const event of getPending().slice(0,8)) {
      if (getConfig()?.key !== c.key) break;
      if (!eventStillExists(event,c)) { removePending(event.eventKey,c); continue; }
      const result = await request(c.key,'/event',{
        eventKey:event.eventKey,kind:event.kind,parentEmail:event.parentEmail
      });
      if (result.ok) {
        removePending(event.eventKey,c);
        notice = result.json.duplicate?'Duplicate email event ignored.':'Event accepted by email queue.';
      } else if (result.status===429 || result.status===403) {
        notice = result.json.error || 'Email service paused; check connection.';
        break; // keep the pending event, retry later (or disconnect to discard)
      } else if (result.status>=400 && result.status<500) {
        removePending(event.eventKey,c);
        notice = result.json.error || 'Invalid event skipped.';
      } else { notice = 'Email worker unavailable; queued events will wait.'; break; }
    }
  } catch {
    notice = 'Email worker offline/unreachable. Pending browser events will wait.';
  } finally { flushing=false; }
}
function scheduleFlush() {
  if (deferred) return;
  deferred=true;
  setTimeout(()=>{deferred=false; void flushPending();},0);
}
if (typeof window !== 'undefined' && window.location.origin===ORIGIN) {
  const timer=setInterval(()=>{if(getConfig()&&getPending().length) scheduleFlush();},15000);
  if(import.meta.hot) import.meta.hot.dispose(()=>clearInterval(timer));
}
