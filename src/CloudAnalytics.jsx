import React,{useMemo,useState} from 'react';
import {Users,QrCode,BarChart3,GraduationCap} from 'lucide-react';
import {calculateAnalytics} from './cloud-analytics.mjs';
const pct=n=>n===null?'—':n+'%';
function Metric({Icon,value,label}){return <div className="metric"><Icon size={22}/><strong>{value}</strong><span>{label}</span></div>;}
export default function CloudAnalytics({data,profile,limit=200}){
 const [selected,setSelected]=useState('');
 const classes=useMemo(()=>[...new Set((data?.roster||[]).map(s=>s.class_code).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})),[data?.roster]);
 const chosen=classes.includes(selected)?selected:'';
 const analytics=useMemo(()=>calculateAnalytics(data,chosen),[data,chosen]);
 if(!['admin','teacher'].includes(profile?.role))return null;
 return <>
  <div className="panel" style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:12,marginBottom:16}}>
   <div><h2 style={{margin:0}}>Attendance &amp; Academic Analytics</h2><p className="muted small" style={{marginBottom:0}}>Live online records available to your account.</p></div>
   <label style={{display:'grid',gap:4,minWidth:180}}>Class / section<select value={chosen} onChange={e=>setSelected(e.target.value)}><option value="">All authorized classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></label>
  </div>
  <div className="metrics">
   <Metric Icon={Users} value={analytics.count} label="Visible students"/>
   <Metric Icon={QrCode} value={analytics.total} label="Attendance records"/>
   <Metric Icon={BarChart3} value={pct(analytics.rate)} label="Attendance rate (recorded days)"/>
   <Metric Icon={GraduationCap} value={pct(analytics.average)} label="Average exam score"/>
  </div>
  <section className="panel">
   <header className="panel-head"><h2>Student attendance overview</h2><span className="badge">{analytics.count} students</span></header>
   <div style={{display:'grid',gap:18}}>
    {analytics.students.map(s=><div key={s.id} style={{display:'grid',gridTemplateColumns:'minmax(100px,1fr) minmax(80px,4fr) 48px',gap:12,alignItems:'center'}}>
      <div style={{overflowWrap:'anywhere'}}><strong style={{fontSize:13}}>{s.name}</strong><div className="muted small">{s.classCode} · {s.attendanceCount} recorded</div></div>
      <div aria-label={s.rate===null?'No attendance records':s.rate+'% of recorded days attended'} style={{height:11,background:'#e9eef2',borderRadius:12,overflow:'hidden'}}><div style={{width:(s.rate??0)+'%',height:'100%',background:'#f47b20',borderRadius:12}}/></div>
      <strong style={{textAlign:'right',color:'#18304b',fontSize:13}}>{pct(s.rate)}</strong>
    </div>)}
    {!analytics.students.length&&<p className="muted">No authorized students available.</p>}
   </div>
   <p className="muted small" style={{marginTop:20}}>Present and late count as attended. Unrecorded days are not treated as absent. A dash means no records.</p>
  </section>
  <section className="panel"><header className="panel-head"><h2>Attendance breakdown</h2></header>
   <div className="metrics" style={{gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))'}}>
    <Metric Icon={QrCode} value={analytics.present} label="Present"/><Metric Icon={QrCode} value={analytics.late} label="Late"/><Metric Icon={QrCode} value={analytics.absent} label="Absent"/>
   </div>
   <p className="muted small">Average exam score uses {analytics.resultCount} available exam results. Only the current authorized roster and latest {limit} attendance / result rows are included; this is not an all-time report. Use Refresh to load new records.</p>
  </section>
 </>;
}
