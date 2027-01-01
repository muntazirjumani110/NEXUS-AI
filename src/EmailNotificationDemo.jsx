// NEXUS AI local Gmail controls. Admin role here is only a demo UI;
// independent worker key + recipient verification restrict local demo delivery.
import React,{useEffect,useState} from 'react';
import {connectEmailDemo,disconnectEmailDemo,getEmailStatus,sendEmailTest,emailDemoConfig,emailClientStatus} from './email-demo.js';

export default function EmailNotificationDemo(){
  const [key,setKey]=useState('');
  const [config,setConfig]=useState(emailDemoConfig);
  const [info,setInfo]=useState(null);
  const [client,setClient]=useState(emailClientStatus);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let mounted=true;
    async function update(){
      try { const status=await getEmailStatus(); if(mounted){setInfo(status);setError('');} }
      catch { if(mounted){setInfo(null);setError('Email worker offline or key expired. Reconnect after restarting it.');} }
      if(mounted)setClient(emailClientStatus());
    }
    void update();
    const timer=setInterval(update,5000);
    return()=>{mounted=false;clearInterval(timer);};
  },[config?.mailbox,config?.mode,config?.revision]);
  async function connect(e){
    e.preventDefault();setBusy(true);setMessage('');setError('');
    try{
      const result=await connectEmailDemo(key);
      setConfig({...emailDemoConfig(),revision:Date.now()});setInfo(result);setKey('');
      setMessage('Connected. Test email first, then mark a new demo attendance record.');
    }catch(err){setError(err.message||'Could not connect. Start the worker on port 8021.');}
    finally{setBusy(false);}
  }
  async function test(){
    setBusy(true);setMessage('');
    try{const result=await sendEmailTest();setMessage(result.duplicate?'Test already queued this minute.':'Test accepted by queue. Check status and your Gmail inbox.');}
    catch(err){setError(err.message||'Test queue unavailable');}
    finally{setBusy(false);}
  }
  function disconnect(){disconnectEmailDemo();setConfig(null);setInfo(null);setMessage('Disconnected. Browser pending emails cleared.');setError('');setClient(emailClientStatus());}
  return <section className="panel">
    <header className="panel-head"><h2>Parent email notifications</h2><span className="badge">{info?info.mode==='dry-run'?'Simulation':'Gmail connected':'Not connected'}</span></header>
    <p className="muted">Verified-recipient local demo. New saved attendance and submitted results notify the linked parent email only when that mailbox was verified and enabled in the local email worker. No real student names, photos or grades are emailed.</p>
    <form onSubmit={connect}>
      <label>Private email worker key<input type="password" autoComplete="off" value={key} onChange={e=>setKey(e.target.value)} required placeholder="Key printed in email terminal"/></label>
      <div className="button-row">
        <button className="btn" type="submit" disabled={busy||!key}>{config?'Reconnect':'Connect email service'}</button>
        {config&&<button type="button" className="btn secondary" onClick={disconnect} disabled={busy}>Disconnect</button>}
      </div>
    </form>
    {config&&<div className="callout">Sender / connection test: <strong>{config.mailbox}</strong>. Use a newly saved record, not an existing attendance row.</div>}
    {info&&<div className="email-recipient-list">
      <h3>Enabled demo recipient mailboxes</h3>
      <ul>{(info.verifiedRecipients||[info.mailbox]).map(address=><li key={address}>{address} {address===info.mailbox?' (sender)':' (mailbox verified)'}</li>)}</ul>
      <p className="muted small">To enable another consenting adult test inbox, restart only the email worker, enter the address and complete its NEXUS verification code. In Accounts &amp; Approvals, use the same email on the linked fictional parent account. Omitting an address on restart disables it.</p>
    </div>}
    {info&&<><div className="button-row"><button className="btn secondary" type="button" disabled={busy} onClick={test}>Queue test email</button></div>
      <p>Queue: {(info.counts.queued||0)+(info.counts.sending||0)} · {info.mode==='dry-run'?'Simulated':'SMTP accepted'}: {info.mode==='dry-run'?info.counts.simulated||0:info.counts.sent||0} · Failed / uncertain: {(info.counts.failed||0)+(info.counts.uncertain||0)} · Cancelled: {info.counts.cancelled||0}</p>
      {info.latest&&<p className="muted">Latest: {info.latest.kind} — {info.latest.state}{info.latest.reason?' · '+info.latest.reason:''}</p>}
      <p className="muted small">Demo limit: {info.limit} queued events per rolling 24 hours, including tests and verification messages. SMTP acceptance does not guarantee inbox delivery.</p>
    </>}
    {config&&<p className="muted small">Browser pending: {client.pending}. {client.notice}</p>}
    {error&&<p className="form-error" role="alert">{error}</p>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
