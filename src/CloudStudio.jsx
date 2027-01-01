import React,{useState,useEffect,useRef} from 'react';
import {Mic,Send,Volume2,Sparkles,Download} from 'lucide-react';
import {askStudio,chatHistory,isLinkedStudio} from './cloud-studio.js';
import CloudKnowledge from './CloudKnowledge.jsx';
import {generateStudioImage} from './cloud-image.js';
import './studio.css';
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
export default function CloudStudio({role,session}){
 const linked=isLinkedStudio();
 const [accessKey,setAccessKey]=useState(''),[knowledgeOpen,setKnowledgeOpen]=useState(false);
 const [rows,setRows]=useState([]),[input,setInput]=useState(''),[mode,setMode]=useState('Chat'),[picturePrompt,setPicturePrompt]=useState('');
 const [busy,setBusy]=useState(false),[voice,setVoice]=useState('en-US'),[notice,setNotice]=useState('');
 const [listening,setListening]=useState(false);
 const feed=useRef(),mic=useRef(),active=useRef(),sending=useRef(false),imageURLs=useRef([]);
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
 function release(){
  active.current?.abort(); active.current=null;
  mic.current?.abort();mic.current=null;window.speechSynthesis?.cancel();
  sending.current=false;
 }
 function clearImages(){imageURLs.current.forEach(url=>URL.revokeObjectURL(url));imageURLs.current=[]}
 useEffect(()=>()=>{release();clearImages()},[]);
 useEffect(()=>{if(stick.current&&feed.current)feed.current.scrollTop=feed.current.scrollHeight},[rows,busy]);
 function saveChat(){
  const transcript=rows.map(r=>[r.role==='user'?'You':'NEXUS',r.content||r.error||'[Generated image — download separately]'].join(' • ')).join('\n\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([transcript],{type:'text/plain;charset=utf-8'}));
  link.download='Nexus-chat.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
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
 // Cloud demo history stays only in component memory; never localStorage or Supabase.
 const [chats,setChats]=useState([]);
 const [cid,setCid]=useState(()=>crypto.randomUUID()),[panel,setPanel]=useState(false);
 const lang='English';const [elapsed,tick]=useState(0);
 const stick=useRef(true);
  const [answerMode,setAnswerMode]=useState('Short');
 useEffect(()=>{
  if(busy||!rows.length)return;
  const saved=rows.filter(r=>r.content&&r.kind!=='image'&&!r.error&&!r.stopped&&!r.pending).slice(-60);
  if(!saved.length)return;
  setChats(old=>[{id:cid,title:saved[0].content.slice(0,55),rows:saved,lang},...old.filter(c=>c.id!==cid)].slice(0,12));
 },[busy,rows]);
 function openChat(c){
  release();clearImages();setListening(false);setBusy(false);setInput('');setPicturePrompt('');setMode('Chat');setRows(c?.rows||[]);
  setNotice('');setPanel(false);setCid(c?.id||crypto.randomUUID());stick.current=true;
 }
 function removeChat(id){
  if(!confirm(id?'Delete this chat from this tab?':'Clear all saved chats for this account in this tab?'))return;
  const rest=id?chats.filter(c=>c.id!==id):[];
  setChats(rest);if(!id||id===cid)openChat();
 }
 useEffect(()=>{
  if(!busy)return;
  const start=performance.now(),timer=setInterval(()=>tick((performance.now()-start)/1000),200);
  return ()=>clearInterval(timer)
 },[busy]);
 function stopReply(){
  active.current?.abort();active.current=null;sending.current=false;
  setRows(old=>old.map(r=>r.pending?{...r,pending:false,stopped:true}:r));
  setBusy(false);setNotice('Stopped waiting. The cloud request may already have used quota.');
 }
 async function send(e,repeat){
  e.preventDefault();const prompt=(repeat||input).trim(),imagePrompt=mode==='Answer + Image'?picturePrompt.trim():prompt;
  if(!prompt||busy||sending.current)return;
  if(!(linked?['admin','teacher','student','parent']:['admin','teacher']).includes(role)){setNotice('Staff access only.');return}
  if(!linked&&accessKey.length<32){setNotice('Enter the private Studio access key.');return}
  if(prompt.length>1500||imagePrompt.length>1500){setNotice('Message exceeds 1,500 characters.');return}
  if(mode!=='Chat'&&!imagePrompt){setNotice('Enter an image prompt.');return}
  if(mode!=='Chat'&&imageURLs.current.length>=6){setNotice('Six images in this chat. Download your images, then start a new chat.');return}
  sending.current=true;
  const ctrl=active.current=new AbortController(),started=performance.now();
  const history=chatHistory(rows.filter(r=>r.kind!=='image'),prompt);
  const kinds=mode==='Chat'?['chat']:mode==='Image'?['image']:['chat','image'];
  const replies=kinds.map(kind=>({id:crypto.randomUUID(),role:'assistant',kind,pending:true,content:''}));
  const users=mode==='Image'?[{role:'user',kind:'image',content:prompt}]:mode==='Answer + Image'?[{role:'user',content:prompt},{role:'user',kind:'image',content:imagePrompt}]:[{role:'user',content:prompt}];
  stick.current=true;tick(0);setInput('');setPicturePrompt('');setBusy(true);setNotice('');
  setRows(old=>[...old,...users,...replies]);
  const valid=()=>!ctrl.signal.aborted&&active.current===ctrl;
  async function run(reply){
   const update=patch=>{if(valid())setRows(old=>old.map(r=>r.id===reply.id?{...r,...patch}:r))};
   try{
    if(reply.kind==='chat'){
     const text=await askStudio(session,accessKey,history,lang,answerMode,ctrl.signal);
     update({content:text,pending:false,seconds:((performance.now()-started)/1000).toFixed(1)});
    }else{
     const r=await generateStudioImage(session,accessKey,imagePrompt,ctrl.signal);if(!valid())return;
     const url=URL.createObjectURL(r.blob);imageURLs.current.push(url);
     update({url,extension:r.extension,prompt:imagePrompt,pending:false,seconds:((performance.now()-started)/1000).toFixed(1)});
    }
   }catch(err){update({pending:false,error:(reply.kind==='image'?'Image':'Chat')+' • '+err.message})}
  }
  try{await Promise.all(replies.map(run))}
  finally{if(active.current===ctrl){active.current=null;sending.current=false;setBusy(false)}}
 }
 if(knowledgeOpen)return <CloudKnowledge key={session.userId} role={role} session={session} accessKey={accessKey} onClose={()=>setKnowledgeOpen(false)}/>;
 return <section className="nxstudio">
  <header><Sparkles/><strong>NEXUS AI Studio</strong><small>{role.toUpperCase()}</small>
   <button type="button" disabled={busy||listening||(!linked&&accessKey.length<32)} onClick={()=>{release();setKnowledgeOpen(true)}}>Knowledge Assistant</button>
   {rows.length>0&&<button onClick={saveChat}>Save chat</button>}
   <button disabled={busy} aria-expanded={panel} onClick={()=>setPanel(!panel)}>History ({chats.length})</button>
   <button disabled={busy} onClick={()=>openChat()}>+ New chat</button></header>
  {panel&&<div className="nxarchive">
   <strong>Recent chats · Until you leave Studio</strong>
   {chats.length>0&&<button onClick={()=>removeChat(null)}>Clear history</button>}
   {chats.map(c=><div key={c.id}><button onClick={()=>openChat(c)}>{c.title}</button>
    <button aria-label={'Delete '+c.title} onClick={()=>removeChat(c.id)}>Delete</button></div>)}
  </div>}
  <div className="nxfeed" ref={feed} onScroll={e=>{const f=e.currentTarget;stick.current=f.scrollHeight-f.scrollTop-f.clientHeight<80}} role="log" aria-live="polite">
   {!rows.length&&<div className="nxintro"><Sparkles size={32}/><h2>What would you like to explore?</h2>
   <p>Ask a question, create an illustration or do both.</p>
   <button onClick={()=>{setMode('Chat');setInput(examples[role])}}>{examples[role]}</button>
   <button onClick={()=>{setMode('Answer + Image');setInput('Explain why Saturn has rings');setPicturePrompt('Realistic Saturn in space without text or labels')}}>Explain and illustrate Saturn</button></div>}
   {rows.map((r,i)=><article key={i} className={r.role} dir="auto">
     {r.role==='assistant'&&r.content?
      <div className="nxmarkdown">
       <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{
        img:()=>null,
        a:({children})=><span>{children}</span>,
        pre:({children})=> <>{children}</>,
        code:({className,children,node,...props})=>{
         const match=/language-([\w+#.-]+)/.exec(className||'');
         const code=String(children).replace(/\n$/,'');
         if(!match&&!String(children).includes('\n'))return <code className={className}>{children}</code>;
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
    {r.seconds&&<small className="nxstamp">Cloud response · {r.seconds}s</small>}
    {r.url&&<><img src={r.url} alt={r.prompt} decoding="async"/><a href={r.url} download={'Nexus-'+i+'.'+r.extension}><Download size={15}/> Save image ({r.extension.toUpperCase()})</a></>}
    {r.content&&!r.pending&&<div><button onClick={()=>speak(r.content)}><Volume2 size={14}/> Listen</button>
    <button style={{marginLeft:14}} onClick={async()=>{try{await navigator.clipboard.writeText(r.content);setNotice('Copied.')}catch{setNotice('Select the text to copy manually.')}}}>Copy</button>
    {r.role==='user'&&<button style={{marginLeft:14}} disabled={busy} onClick={()=>{setMode(r.kind==='image'?'Image':'Chat');setInput(r.content)}}>Edit</button>}</div>}
   </article>)}
  </div>
  {busy&&<div className="nxprogress" role="status">Generating · {elapsed.toFixed(1)}s <button onClick={stopReply}>Stop waiting</button></div>}
  <form onSubmit={e=>send(e)}>
   {linked&&<small>AI Studio connected through your NEXUS login · No key needed. Educational prompts only.</small>}
   {!linked&&<label>Private Studio access key<input type="password" autoComplete="off" value={accessKey} disabled={busy} onChange={e=>setAccessKey(e.target.value)} placeholder="Enter your secret key" maxLength={256}/></label>}
   <div className="nxtools">{['Chat','Image','Answer + Image'].map(m=><button key={m} type="button" disabled={busy} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}
   <label>Answer <select value={answerMode} disabled={busy} onChange={e=>setAnswerMode(e.target.value)}>
    <option value="Short">Short</option>
    <option value="Detailed">Detailed</option>
    </select></label>

    <span>English</span></div>
   <textarea aria-label="Message" dir="auto" maxLength={1500} placeholder={mode==='Image'?'Describe the image in English...':'Ask an educational question...'} value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing)send(e)}}/>
   {mode==='Answer + Image'&&<label style={{display:'block'}}>Image prompt<textarea aria-label="Image prompt" maxLength={1500} value={picturePrompt} disabled={busy} onChange={e=>setPicturePrompt(e.target.value)} placeholder="Describe only the picture in English."/></label>}
   {mode!=='Chat'&&<small>FLUX.1 Schnell · Generate educational illustrations from text only. Do not include real student information.</small>}
   <div className="nxtools"><button type="button" onClick={dictate}><Mic size={16}/>{listening?'Stop mic':'Dictate'}</button>
    <button type="button" disabled={!input.trim()} onClick={()=>speak(input)}>Read text</button>
    <button type="button" onClick={()=>window.speechSynthesis?.cancel()}>Mute</button>

    {mode==='Chat'&&rows.some(r=>r.role==='user'&&r.kind!=='image')&&<button type="button" disabled={busy||!!input} onClick={e=>send(e,[...rows].reverse().find(r=>r.role==='user'&&r.kind!=='image').content)}>Retry</button>}
    <button className="nxsend" disabled={busy||!input.trim()||(!linked&&accessKey.length<32)||(mode==='Answer + Image'&&!picturePrompt.trim())}><Send size={15}/> Send</button></div>
   {notice&&<p role="alert">{notice}</p>}
   <small>Online educational workspace · Prompts are sent to Cloudflare. Do not include private student information or credentials. Verify AI answers. Voice may use browser online services. Chat history and image previews are cleared on leaving Studio. Download images before opening a new chat.</small>
  </form>
 </section>
}
