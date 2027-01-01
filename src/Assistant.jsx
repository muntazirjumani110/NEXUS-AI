import React,{useState,useEffect,useRef} from 'react';
import {Mic,Send,Volume2,Sparkles,Download} from 'lucide-react';
import {today} from './data';
import './studio.css';
import KnowledgeAssistant from './KnowledgeAssistant';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';

const examples={
 student:'Explain Python loops with an example',
 teacher:'Create a five-question quiz about gravity',
 parent:'Create a homework routine for children',
 admin:'Write a welcome note for orientation'
};
async function request(path,body,signal){
 const r=await fetch('/studio/'+path,{method:'POST',signal,headers:{'Content-Type':'application/json','X-Nexus-Studio':'1'},body:JSON.stringify(body)});
 if(!r.ok)throw Error((await r.json().catch(()=>({}))).detail?.toString()||'Start Studio on port 8017 and open localhost:5173.');
 if(path==='image'){
  if(!r.headers.get('content-type')?.startsWith('image/png'))throw Error('No PNG received. Check Studio setup.');
  return r.blob();
 }
 return r;
}

export default function Assistant({role,students,attendance,results}){
 const [knowledgeOpen,setKnowledgeOpen]=useState(false);
 const [rows,setRows]=useState([]),[mode,setMode]=useState('Chat'),[input,setInput]=useState('');
 const [busy,setBusy]=useState(false),[voice,setVoice]=useState('en-US'),[notice,setNotice]=useState('');
 const [picturePrompt,setPicturePrompt]=useState('');
 const [share,setShare]=useState(false),[listening,setListening]=useState(false);
 const feed=useRef(),mic=useRef(),active=useRef(),urls=useRef([]);
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 // Only counts computed from the dashboard's already filtered rows can accompany chat.
 const day=today(),marked=attendance.filter(a=>a.date===day);
 const summary=students.length+' visible student(s). '+day+' • '+marked.filter(a=>a.status==='present').length+' present, '+marked.filter(a=>a.status==='absent').length+' marked absent. '+results.length+' recorded attempts, '+results.filter(r=>r.passed).length+' passed.';
 function release(){
  active.current?.abort(); active.current=null;
  mic.current?.abort();mic.current=null;window.speechSynthesis?.cancel();
  urls.current.forEach(url=>URL.revokeObjectURL(url));urls.current=[];
 }
 useEffect(()=>()=>release(),[]);
 useEffect(()=>{if(stick.current&&feed.current)feed.current.scrollTop=feed.current.scrollHeight},[rows,busy]);
 function saveChat(){
  const transcript=rows.map(r=>[r.role==='user'?'You':'NEXUS',r.content||r.error||'[Image — save PNG separately]'].join(' • ')).join('\n\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([transcript],{type:'text/plain;charset=utf-8'}));
  link.download='Nexus-chat.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
 }
 async function attach(e){
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  if(file.size>12000)return setNotice('Choose a short text file under 12 KB.');
  try{
   const text=await file.text();
   if(text.length+input.length+1>1500)return setNotice('Shorten the text to fit 1,500 characters, including the question.');
   setInput((input+'\n'+text).trim());setNotice('Text inserted. Review before sending.');
  }catch{setNotice('Could not read this file.')}
 }
 function speak(text){
  if(!window.speechSynthesis)return setNotice('Read aloud is unavailable here.');
  speechSynthesis.cancel();
  const line=new SpeechSynthesisUtterance(text);
  line.lang=voice;line.onerror=e=>{if(!['canceled','interrupted'].includes(e.error))setNotice('Try another installed voice or language.')};
  speechSynthesis.speak(line);
 }
 function dictate(){
  if(listening)return mic.current?.stop();
  if(!Recognition)return setNotice('This browser does not support dictation. You can type here.');
  const m=mic.current=new Recognition();m.lang=voice;
  m.onresult=e=>mic.current===m&&setInput(old=>(old+' '+e.results[0][0].transcript).trim().slice(0,1500));
  m.onerror=e=>{if(e.error!=='aborted')setNotice('Mic issue • '+e.error+'. Check permission and language.')};
  m.onend=()=>setListening(false);
  try{setNotice('');m.start();setListening(true)}catch{setNotice('Microphone unavailable.')}
 }
 // Session history stays in this tab. Never save image data or in-flight replies.
 const [key]=useState(()=>{try{const id=sessionStorage.getItem('nexus-step8-session');return id?'nx-studio-v2:'+role+':'+id:null}catch{return null}});
 const [chats,setChats]=useState(()=>{try{return key?JSON.parse(sessionStorage.getItem(key)||'[]'):[]}catch{return []}});
 const [cid,setCid]=useState(()=>crypto.randomUUID()),[panel,setPanel]=useState(false);
 const [lang,setLang]=useState('English'),[elapsed,tick]=useState(0);
 const stick=useRef(true);
  const [answerMode,setAnswerMode]=useState('Short');
 useEffect(()=>{
  if(busy||!key||!rows.length)return;
  const saved=rows.filter(r=>r.content&&!r.error&&!r.stopped&&!r.pending).slice(-60);
  if(!saved.length)return;
  const next=[{id:cid,title:rows[0].content.slice(0,55),rows:saved,lang},...chats.filter(c=>c.id!==cid)].slice(0,12);
  try{sessionStorage.setItem(key,JSON.stringify(next));setChats(next)}
  catch{setNotice('History could not be saved. Use Save chat.')}
 },[busy,rows]);
 function openChat(c){
  release();setListening(false);setBusy(false);setInput('');setPicturePrompt('');setRows(c?.rows||[]);setLang('English');
  setNotice('');setShare(false);setPanel(false);setMode('Chat');setCid(c?.id||crypto.randomUUID());stick.current=true;
 }
 function removeChat(id){
  if(!confirm(id?'Delete this chat from this tab?':'Clear all saved chats for this account in this tab?'))return;
  const rest=id?chats.filter(c=>c.id!==id):[];
  try{sessionStorage.setItem(key,JSON.stringify(rest))}catch{return setNotice('Could not clear history.')}
  setChats(rest);if(!id||id===cid)openChat();
 }
 useEffect(()=>{
  if(!busy)return;
  const start=performance.now(),timer=setInterval(()=>tick((performance.now()-start)/1000),200);
  return ()=>clearInterval(timer)
 },[busy]);
 function stopReply(){
  active.current?.abort();active.current=null;
  setRows(old=>old.map(r=>r.pending?{...r,pending:false,stopped:true}:r));
  setBusy(false);setNotice('Stopped. Partial text stays out of future prompts.');
 }
 async function send(e,repeat){
  e.preventDefault();
  const prompt=(repeat||input).trim();if(!prompt||busy)return;
  const imagePrompt=mode==='Answer + Image'?picturePrompt.trim():prompt;
  if(mode==='Answer + Image'&&!imagePrompt){
   setNotice('Enter a separate image prompt.');
   return;
  }
  const ctrl=active.current=new AbortController();
  const user={role:'user',content:prompt};
  const history=[...rows.filter(r=>r.content&&!r.error&&!r.stopped).map(r=>({role:r.role,content:r.content.slice(0,4000)})),user].slice(-9);
  stick.current=true;tick(0);setInput('');setBusy(true);setNotice('');setRows(old=>[...old,user]);
  async function run(kind){
   const started=performance.now(),id=crypto.randomUUID();
   const update=patch=>{if(!ctrl.signal.aborted)setRows(old=>old.map(r=>r.id===id?{...r,...patch}:r))};
   setRows(old=>[...old,{id,role:'assistant',pending:true,content:''}]);
   try{
    if(kind==='chat'){
     const body={audience:role,history,summary:share?summary:'',language:'English',answer_mode:answerMode,stream:true};
     let text='',first;
     const res=await request('chat',body,ctrl.signal);
     function add(chunk){
      if(!chunk)return;
      first??=performance.now();text+=chunk;update({content:text});
     }
     let limited=false;
     if(res.headers.get('content-type')?.includes('ndjson')){
      const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer='',complete=false;
      while(true){
       const part=await reader.read();if(part.done)break;
       buffer+=part.value;const lines=buffer.split('\n');buffer=lines.pop();
       for(const line of lines){
        if(!line.trim())continue;
        const msg=JSON.parse(line);
        if(msg.error)throw Error(msg.error);
        add(msg.text);
        if(msg.done){complete=true;limited=msg.limited}
       }
      }
      if(!complete)throw Error('Connection interrupted. Please retry.');
     }else add((await res.json()).text);
     if(!text.trim())throw Error('No reply received.');
     update({pending:false,limited,seconds:((performance.now()-started)/1000).toFixed(1),first:((first-started)/1000).toFixed(1)});
    }else{
     const value=await request('image',{prompt:imagePrompt},ctrl.signal);if(ctrl.signal.aborted)return;
     const url=URL.createObjectURL(value);urls.current.push(url);
     update({pending:false,url,prompt:imagePrompt});
    }
   }catch(err){update({pending:false,error:kind+' • '+err.message})}
  }
  await Promise.all((mode==='Chat'?['chat']:mode==='Image'?['image']:['chat','image']).map(run));
  if(active.current===ctrl){active.current=null;setBusy(false)}
 }
 if(knowledgeOpen)return <KnowledgeAssistant role={role} onClose={()=>setKnowledgeOpen(false)}/>;
 return <section className="nxstudio">
  <header><Sparkles/><strong>NEXUS AI Studio</strong><small>{role.toUpperCase()}</small>
   <button type="button" disabled={busy||listening} onClick={()=>{window.speechSynthesis?.cancel();setKnowledgeOpen(true)}}>Knowledge Assistant</button>
   {rows.length>0&&<button onClick={saveChat}>Save chat</button>}
   <button disabled={busy||!key} aria-expanded={panel} onClick={()=>setPanel(!panel)}>History ({chats.length})</button>
   <button disabled={busy} onClick={()=>openChat()}>+ New chat</button></header>
  {panel&&<div className="nxarchive">
   <strong>Recent chats · This tab only</strong>
   {chats.length>0&&<button onClick={()=>removeChat(null)}>Clear history</button>}
   {chats.map(c=><div key={c.id}><button onClick={()=>openChat(c)}>{c.title}</button>
    <button aria-label={'Delete '+c.title} onClick={()=>removeChat(c.id)}>Delete</button></div>)}
  </div>}
  <div className="nxfeed" ref={feed} onScroll={e=>{const f=e.currentTarget;stick.current=f.scrollHeight-f.scrollTop-f.clientHeight<80}} role="log" aria-live="polite">
   {!rows.length&&<div className="nxintro"><Sparkles size={32}/><h2>What would you like to explore?</h2>
   <p>Ask a question, create an illustration or do both.</p>
   <button onClick={()=>{setInput(examples[role]);setMode('Chat')}}>{examples[role]}</button>
   <button onClick={()=>{setInput('Explain why Saturn has rings');setPicturePrompt('Realistic Saturn in space without text or labels');setMode('Answer + Image')}}>Explain and illustrate Saturn</button></div>}
   {rows.map((r,i)=><article key={i} className={r.role} dir="auto">
     {r.role==='assistant'&&r.content?
      <div className="nxmarkdown">
       <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{
        img:()=>null,
        pre:({children})=> <>{children}</>,
        code:({className,children,node,...props})=>{
         const match=/language-([\\w+#.-]+)/.exec(className||'');
         const code=String(children).replace(/\\n$/,'');
         if(!match&&!String(children).includes('\\n'))return <code className={className}>{children}</code>;
         return <div dir="ltr" style={{margin:'12px 0',maxWidth:'100%',overflow:'auto'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'8px 12px',background:'#20242c',color:'#fff',borderRadius:'8px 8px 0 0'}}>
           <span>{match?.[1]||'Code'}</span>
           <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(code);setNotice('Code copied.')}catch{setNotice('Copy failed. Select code manually.')}}}>Copy Code</button>
          </div>
          <SyntaxHighlighter language={match?.[1]||'text'} style={vscDarkPlus} customStyle={{margin:0,borderRadius:'0 0 8px 8px',fontSize:'13px'}}>{code}</SyntaxHighlighter>
         </div>
        }
       }}>{r.content}</ReactMarkdown>
      </div>:r.content}
    {r.error&&<span role="alert">{r.error}</span>}
    {r.pending&&<span className="nxpulse">{r.content?'▌':'Working…'}</span>}
    {r.stopped&&<small> · Stopped</small>}
    {r.seconds&&<small className="nxstamp">First text {r.first}s · Total {r.seconds}s {r.limited?'· Length limit reached':''}</small>}
    {r.url&&<><img src={r.url} alt={r.prompt}/><a href={r.url} download={'Nexus-'+i+'.png'}><Download size={15}/> Save PNG</a></>}
    {r.content&&!r.pending&&<div><button onClick={()=>speak(r.content)}><Volume2 size={14}/> Listen</button>
    <button style={{marginLeft:14}} onClick={async()=>{try{await navigator.clipboard.writeText(r.content);setNotice('Copied.')}catch{setNotice('Select the text to copy manually.')}}}>Copy</button>
    {r.role==='user'&&<button style={{marginLeft:14}} disabled={busy} onClick={()=>setInput(r.content)}>Edit</button>}</div>}
   </article>)}
  </div>
  {busy&&<div className="nxprogress" role="status">Generating · {elapsed.toFixed(1)}s <button onClick={stopReply}>{mode==='Chat'?'Stop generation':'Stop waiting'}</button></div>}
  <form onSubmit={e=>send(e)}>
   <div className="nxtools">{['Chat','Image','Answer + Image'].map(m=><button type="button" disabled={busy} key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}
   <label>Answer <select value={answerMode} disabled={busy} onChange={e=>setAnswerMode(e.target.value)}>
    <option value="Short">Short</option>
    <option value="Detailed">Detailed</option>
    </select></label>

    <span>English</span></div>
   <textarea aria-label="Message" dir="auto" maxLength={1500} placeholder={mode==='Answer + Image'?'Enter your question for the text answer.':mode==='Image'?'Describe the image in English.':'Ask anything...'} value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing)send(e)}}/>
   {mode==='Answer + Image'&&<label style={{display:'block',marginTop:8}}>
    Image prompt
    <textarea
     aria-label="Image prompt"
     maxLength={1500}
     disabled={busy}
     placeholder="Describe only the picture in English."
     value={picturePrompt}
     onChange={e=>setPicturePrompt(e.target.value)}
    />
   </label>}
   {mode!=='Chat'&&<small>
    Image prompts are sent to Cloudflare. Do not include private information.
   </small>}
   <div className="nxtools"><button type="button" onClick={dictate}><Mic size={16}/>{listening?'Stop mic':'Dictate'}</button>
    <button type="button" disabled={!input.trim()} onClick={()=>speak(input)}>Read text</button>
    <button type="button" onClick={()=>window.speechSynthesis?.cancel()}>Mute</button>
    <label style={{cursor:'pointer'}}>+ Text file<input type="file" hidden accept=".txt,.md,.csv" onChange={attach}/></label>
    {rows.some(r=>r.role==='user')&&<button type="button" disabled={busy||!!input} onClick={e=>send(e,[...rows].reverse().find(r=>r.role==='user').content)}>Retry</button>}
    <button className="nxsend" disabled={busy||!input.trim()||(mode==='Answer + Image'&&!picturePrompt.trim())}><Send size={15}/> Send</button></div>
   {notice&&<p role="alert">{notice}</p>}
   <label><input type="checkbox" checked={share} onChange={e=>setShare(e.target.checked)}/> Include my dashboard counts in chat</label>
   {share&&<p>{summary}</p>}
   <small>Local demo • Avoid private details. Browser voice may use online services. Verify AI answers. History keeps up to 12 chats (60 text messages each) in this tab. Clear history on shared devices.</small>
  </form>
 </section>
}
