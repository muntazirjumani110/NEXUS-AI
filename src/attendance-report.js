/**
 * NEXUS AI - read-only attendance report calculations.
 * Roman Urdu: Sirf is student ka record check karte hain; bina marked day ko Absent nahi kehte.
 * LATE ko class attend karna ginte hain, lekin late ka alag count bhi dikhate hain.
 */
export function buildStudentAttendanceReport(records, studentId, month = 'all') {
  const valid = new Set(['present', 'late', 'absent']);
  const byDate = new Map();
  for (const entry of Array.isArray(records) ? records : []) {
    if (!entry || entry.studentId !== studentId) continue;
    if (typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) continue;
    const status = String(entry.status || '').toLowerCase();
    if (!valid.has(status)) continue;
    if (month !== 'all' && !entry.date.startsWith(`${month}-`)) continue;
    // Duplicate date ka sirf latest stored record use hota hai, double counting nahi hoti.
    byDate.set(entry.date, { ...entry, status });
  }
  const history = [...byDate.values()].sort((a,b) => b.date.localeCompare(a.date));
  const present = history.filter(a=>a.status==='present').length;
  const late = history.filter(a=>a.status==='late').length;
  const absent = history.filter(a=>a.status==='absent').length;
  const recordedDays = present + late + absent;
  const attendedDays = present + late;
  const percentage = recordedDays ? Math.round(100 * attendedDays / recordedDays) : null;
  return { present, late, absent, attendedDays, recordedDays, percentage, history };
}
