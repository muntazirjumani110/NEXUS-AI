import React,{useCallback,useEffect,useRef,useState} from 'react';
import {CheckCircle2,AlertCircle} from 'lucide-react';
import {unlockSounds,playSuccessBeep,soundsEnabled} from './step15-sounds';
import {duplicateAttendanceText} from './cloud-attendance-source.js';

// Reuse original demo sound and .toast styling. Never beep on an unsuccessful save.
export function useCloudAttendanceFeedback(){
  const [toast,setToast]=useState(null);
  const timer=useRef(null);
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
  const start=useCallback(()=>unlockSounds(),[]);
  const show=useCallback((outcome,name,status='present',existingMethod)=>{
    if(outcome!=='saved'&&outcome!=='duplicate')return;
    if(timer.current)clearTimeout(timer.current);
    const saved=outcome==='saved';
    if(saved)playSuccessBeep(soundsEnabled());
    setToast({saved,text:saved
      ?(name||'Student')+' — '+String(status).toUpperCase()+' · Attendance saved'
      :(name||'Student')+' — '+duplicateAttendanceText(existingMethod,existingMethod?status:null)});
    timer.current=setTimeout(()=>{setToast(null);timer.current=null;},3800);
  },[]);
  const element=toast&&<div className="toast" role="status" aria-live="polite"
    style={toast.saved?undefined:{background:'#92400e'}}>
    {toast.saved?<CheckCircle2 size={18}/>:<AlertCircle size={18}/>}
    {toast.text}
  </div>;
  return {start,show,element};
}
