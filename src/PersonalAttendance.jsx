/**
 * NEXUS AI - Student aur Parent ke liye read-only attendance.
 * Roman Urdu: In roles ko QR scanner ya attendance mark karne ke buttons bilkul nahin dikhte.
 * Student ko apna, parent ko sirf linked bachon ka record dikhaya jata hai.
 * NOTE: Local browser demo only; real protection ke liye backend permissions zaroori hain.
 */
import React, { useMemo, useState } from 'react';
import {CalendarDays, CheckCircle2, Clock3, XCircle, Percent, BookOpen} from 'lucide-react';
import {buildStudentAttendanceReport} from './attendance-report';
import './personal-attendance.css';

export default function PersonalAttendance({ current, students, records }) {
  const [childChoice, setChildChoice] = useState('');
  const [month, setMonth] = useState('all');
  const isParent = current.role === 'parent';
  // Child select ke badle old/invalid ID rahe to pehla linked child choose hota hai.
  const selectedStudent = students.find(s => s.id === (isParent ? childChoice : current.id))
    || students[0] || null;
  const months = useMemo(() => [...new Set(
    records.filter(a => students.some(s => s.id === a.studentId) && /^\d{4}-\d{2}-\d{2}$/.test(a.date || ''))
      .map(a=>a.date.slice(0,7))
  )].sort().reverse(), [records, students]);
  const report = buildStudentAttendanceReport(records, selectedStudent?.id, month);

  if (!selectedStudent) return (
    <section className="panel personal-attendance">
      <h2>{isParent ? 'Children Attendance' : 'My Attendance'}</h2>
      <p className="muted">{isParent ? 'No approved child is linked to this parent account yet. Please contact the school Admin.' : 'Your approved student record is not available yet.'}</p>
      <p className="muted small">This is a local browser demo. Other devices do not share attendance data.</p>
    </section>
  );
  return <div className="personal-attendance">
    <section className="panel">
      <div className="pa-topline">
        <div>
          <span className="pa-kicker">{isParent ? 'PARENT PORTAL' : 'STUDENT PORTAL'} · ATTENDANCE RECORD</span>
          <h2>{isParent ? 'Child Attendance Report' : 'My Attendance Report'}</h2>
          <p className="muted small">{selectedStudent.name} · {selectedStudent.className || 'Class not set'} · Roll: {selectedStudent.rollNumber || 'Pending'}</p>
        </div>
        <span className="pa-readonly">Read only</span>
      </div>
      <div className="pa-filters">
        {isParent && <label>Choose your child
          <select aria-label="Choose linked child" value={selectedStudent.id} onChange={e=>setChildChoice(e.target.value)}>
            {students.map(s=><option key={s.id} value={s.id}>{s.name} · {s.className || 'Class'}</option>)}
          </select>
        </label>}
        <label>Attendance period
          <select aria-label="Attendance period" value={month} onChange={e=>setMonth(e.target.value)}>
            <option value="all">All recorded dates</option>
            {months.map(m=><option key={m} value={m}>{new Date(m+'-01T00:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'})}</option>)}
          </select>
        </label>
      </div>
      <div className="pa-metrics">
        <div className="pa-metric"><BookOpen size={19}/><strong>{report.recordedDays}</strong><span>Recorded Days</span></div>
        <div className="pa-metric"><CheckCircle2 size={19}/><strong>{report.present}</strong><span>Present Days</span></div>
        <div className="pa-metric"><Clock3 size={19}/><strong>{report.late}</strong><span>Late Days</span></div>
        <div className="pa-metric"><XCircle size={19}/><strong>{report.absent}</strong><span>Absent Days</span></div>
        <div className="pa-metric pa-percent"><Percent size={19}/><strong>{report.percentage===null?'—':report.percentage+'%'}</strong><span>Attendance Rate</span></div>
      </div>
      <div className="pa-percentage-wrap">
        <div><strong>Attendance percentage</strong><span>{report.attendedDays} attended / {report.recordedDays} recorded days</span></div>
        <div className="pa-progress" aria-label="Attendance percentage bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={report.percentage ?? 0}>
          <span style={{width:`${report.percentage ?? 0}%`}}/>
        </div>
        <p className="muted small">Present + Late = Attended. Percentage is calculated from recorded dates only. Unmarked school days are NOT assumed absent.</p>
      </div>
    </section>
    <section className="panel">
      <header className="panel-head"><h2><CalendarDays size={18} style={{verticalAlign:'middle',marginRight:7,color:'#f47b20'}}/>Date-wise Attendance History</h2><span className="pa-history-count">{report.history.length} record{report.history.length===1?'':'s'}</span></header>
      {report.history.length ? <div className="table-wrap"><table>
        <thead><tr><th>Date</th><th>Day</th><th>Status</th><th>Marked At</th></tr></thead>
        <tbody>{report.history.map(a=><tr key={`${a.studentId}_${a.date}`}>
          <td>{a.date}</td>
          <td>{new Date(a.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'long'})}</td>
          <td><span className={`pa-status pa-${a.status}`}>{a.status.toUpperCase()}</span></td>
          <td>{a.time || '—'}</td>
        </tr>)}</tbody>
      </table></div> : <p className="pa-empty">No attendance has been recorded for this student in this period. Ask the teacher to mark attendance.</p>}
      <p className="muted small">You can view the report only. QR scanning and attendance marking are restricted to Admin and Teacher.</p>
    </section>
  </div>;
}
