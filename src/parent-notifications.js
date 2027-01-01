// Step 20.1: Parent notification contact, NOT a login username.
// Roman Urdu: Email syntax check hai, mailbox ownership verification nahi.
// Is update mein koi email send nahi hoti. Real delivery needs server verification.
export function validParentEmail(value) {
  const email = String(value || '').trim();
  if (!email || email.length > 254 || /[\s\x00-\x1f\x7f]/.test(email)) return false;
  const parts = email.split('@');
  if (parts.length !== 2 || !parts[0] || parts[0].length > 64) return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(parts[0])) return false;
  if (parts[0].startsWith('.') || parts[0].endsWith('.') || parts[0].includes('..')) return false;
  return parts[1].split('.').length >= 2 && parts[1].split('.').every(
    label => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label)
  );
}
export function cleanParentEmail(value, required = false) {
  const email = String(value || '').trim();
  if (!email && !required) return '';
  if (!validParentEmail(email)) throw Error('Enter a valid parent email address.');
  const at = email.lastIndexOf('@');
  return email.slice(0, at + 1) + email.slice(at + 1).toLowerCase();
}
// Parent account is the authoritative destination; no change to phone-based login.
export function setParentNotificationEmail(parent, value) {
  const email = cleanParentEmail(value);
  if ((parent.notificationEmail || '') !== email) {
    parent.notificationEmail = email;
    parent.notificationEmailVerified = false;
    delete parent.notificationEmailVerifiedAt;
  }
  return email;
}
// Signup proposal is copied only when the parent has no saved contact.
// A sibling registering with a different address must not redirect delivery.
export function recordApprovedParentEmail(parent, student) {
  const proposal = student.parentEmail || '';
  if (!validParentEmail(proposal)) return;
  if (!parent.notificationEmail) setParentNotificationEmail(parent, proposal);
}
// Admin correction is deliberate; update all already-linked student contacts.
export function updateLinkedParentEmail(data, parentId, value) {
  const parent = data.users.find(u => u.id === parentId && u.role === 'parent');
  if (!parent || parent.demo) throw Error('Editable parent account not found.');
  const email = setParentNotificationEmail(parent, value);
  for (const student of data.users) {
    if (student.role === 'student' && student.parentId === parentId) student.parentEmail = email;
  }
}
