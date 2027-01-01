import React,{useEffect,useRef,useState} from 'react';
import {BookOpen,ArrowLeft,Send,FileText,Trash2} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import './studio.css';

function workspaceKey(role){
 try{
  const user=sessionStorage.getItem('nexus-step8-session')||'local';
  const name='nexus-knowledge-owner-v1:'+role+':'+user;
  let key=localStorage.getItem(name);
  if(!key){key=crypto.randomUUID();localStorage.setItem(name,key);}
  return key;
 }catch{return crypto.randomUUID();}
}
export default function KnowledgeAssistant({role,onClose}){
 const [key]=useState(()=>workspaceKey(role));
 const [docs,setDocs]=useState([]),[selected,setSelected]=useState('all'),[semantic,setSemantic]=useState(false);
 const [question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[sources,setSources]=useState([]),[retrieval,setRetrieval]=useState('');
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[consent,setConsent]=useState(false),[shared,setShared]=useState(false);
 const active=useRef(null);
 const staff=['admin','teacher'].includes(role);
 const headers={'X-Nexus-Studio':'1','X-Nexus-Knowledge-Key':key};
 async function request(path,opts={}){
  const res=await fetch('/studio/knowledge/'+path,{...opts,headers:{...headers,...opts.headers}});
  if(!res.ok){const j=await res.json().catch(()=>({}));throw Error(typeof j.detail==='string'?j.detail:'Knowledge service unavailable. Restart AI Studio.');}
  return res;
 }
 async function refresh(){
  try{const j=await (await request('documents')).json();setDocs(j.documents);setSemantic(j.semantic_configured);setSelected(old=>old==='all'||j.documents.some(d=>d.id===old)?old:'all');}
  catch(e){setNotice(e.message);}
 }
 useEffect(()=>{refresh();return()=>active.current?.abort();},[]);
 async function upload(e){
  const file=e.target.files?.[0];e.target.value='';
  if(!file||busy||!consent)return;
  if(file.size>8*1024*1024){setNotice('Maximum upload size is 8 MB.');return;}
  if(shared&&!window.confirm('Publish this non-sensitive educational document to every local Knowledge Assistant user?'))return;
  setBusy(true);setNotice('');
  try{
   const res=await request('documents',{method:'POST',headers:{'X-Educational-Only':'1','X-Document-Name':encodeURIComponent(file.name),'X-Document-Shared':staff&&shared?'1':'0','Content-Type':'application/octet-stream'},body:file});
   const j=await res.json();await refresh();setSelected(j.id);setNotice('Document indexed: '+j.chunks+' excerpts.');
  }catch(e){setNotice(e.message);}finally{setBusy(false);}
 }
 async function remove(doc){
  if(busy||!window.confirm('Delete extracted text for '+doc.title+'?'))return;
  setBusy(true);setNotice('');
  try{await request('documents/'+encodeURIComponent(doc.id),{method:'DELETE'});await refresh();setAnswer('');setSources([]);setNotice('Document removed.');}
  catch(e){setNotice(e.message);}finally{setBusy(false);}
 }
 async function ask(e){
  e.preventDefault();if(busy||!question.trim())return;
  const ctrl=active.current=new AbortController();
  setBusy(true);setNotice('');setAnswer('');setSources([]);setRetrieval('');
  try{
   const res=await request('ask',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,body:JSON.stringify({question:question.trim(),document:selected})});
   const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();let buffer='',complete=false;
   while(true){
    const part=await reader.read();if(part.done)break;
    buffer+=part.value;const lines=buffer.split('\n');buffer=lines.pop();
    for(const line of lines){
     if(!line.trim())continue;
     const j=JSON.parse(line);
     if(j.error)throw Error(j.error);
     if(j.sources){setSources(j.sources);setRetrieval(j.retrieval||'');}
     if(j.text)setAnswer(old=>old+j.text);
     if(j.done){complete=true;if(j.limited)setNotice('Answer reached the length limit; ask a shorter follow-up.');}
    }
   }
   if(!complete)throw Error('Reply interrupted. Please try again.');
  }catch(e){setNotice(ctrl.signal.aborted?'Stopped. Partial answer may be incomplete.':e.message);}
  finally{if(active.current===ctrl){active.current=null;setBusy(false);}}
 }
 return <section className="nxstudio">
  <header><BookOpen/><strong>Knowledge Assistant</strong><small>{role.toUpperCase()}</small><button disabled={busy} onClick={onClose}><ArrowLeft size={15}/> AI Studio</button></header>
  <div style={{padding:16}}>
   <h2>Knowledge Base</h2>
   <p className="muted small">Local demo. Upload only educational material you are allowed to share; never upload student profiles, grades, faces, credentials or confidential records. Temporary documents expire after 24 hours. Shared documents are visible to all local users. Existing browser roles are not production authorization.</p>
   <label style={{display:'block'}}><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I confirm this file contains non-sensitive educational material.</label>
   {staff&&<label style={{display:'block'}}><input type="checkbox" checked={shared} disabled={busy} onChange={e=>setShared(e.target.checked)}/> Publish to shared local knowledge base</label>}
   <input aria-label="Upload educational document" type="file" accept=".pdf,.txt,.md" disabled={busy||!consent} onChange={upload}/>
   <p className="muted small">PDF, TXT, Markdown · Up to 8 MB, 100 pages and 100,000 extracted characters · Text PDFs only (no OCR)</p>
   <div style={{maxHeight:240,overflow:'auto'}}>
    {docs.map(d=><div key={d.id} style={{display:'flex',gap:8,alignItems:'center',padding:'8px 0',borderBottom:'1px solid #e4e8ee'}}><FileText size={16}/><button type="button" disabled={busy} onClick={()=>setSelected(d.id)} style={{flex:1,textAlign:'left',overflowWrap:'anywhere'}}>{d.title} <small>· {d.scope} · {d.chunks} excerpts</small></button>{d.deletable&&<button type="button" aria-label={'Remove '+d.title} disabled={busy} onClick={()=>remove(d)}><Trash2 size={15}/></button>}</div>)}
   </div>
   <form onSubmit={ask}>
    <label>Select knowledge source <select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setAnswer('');setSources([]);}}><option value="all">All accessible sources</option>{docs.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
    <div className="nxtools">{['Who is the NEXUS AI project team?','How do I use QR attendance?','Summarize the selected document','Create 5 MCQs from the selected document','Prepare a lesson plan from the selected document'].map(q=><button key={q} type="button" disabled={busy} onClick={()=>setQuestion(q)}>{q}</button>)}</div>
    <textarea maxLength={1500} aria-label="Knowledge question" disabled={busy} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask about a document or the NEXUS AI portal in English."/>
    <div className="nxtools"><button className="nxsend" disabled={busy||!question.trim()}><Send size={15}/> Ask Knowledge Assistant</button>{busy&&active.current&&<button type="button" onClick={()=>active.current?.abort()}>Stop generation</button>}</div>
   </form>
   <p className="muted small">{semantic?'Optional semantic embeddings configured; search can fall back to TF-IDF.':'Local TF-IDF keyword-vector retrieval; semantic embedding model not configured.'} Answers use retrieved excerpts, not necessarily entire documents.</p>
   {busy&&<p role="status">Processing...</p>}{notice&&<p role="status">{notice}</p>}
   {answer&&<article className="assistant" style={{border:'1px solid #e4e8ee',padding:14,borderRadius:12,marginTop:14}}><div className="nxmarkdown"><ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={{img:()=>null}}>{answer}</ReactMarkdown></div><div className="nxtools"><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(answer);setNotice('Copied.');}catch{setNotice('Select answer to copy.');}}}>Copy answer</button></div></article>}
   {retrieval&&<p className="muted small">Retrieval: {retrieval}</p>}
   {sources.length>0&&<div><h3>Retrieved Sources</h3>{sources.map(s=><details key={s.ref} style={{padding:8,borderBottom:'1px solid #e4e8ee'}}><summary>{s.ref} · {s.title} · {s.page?'Page '+s.page+', ':''}Excerpt {s.part}</summary><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{s.text}</p></details>)}</div>}
  </div>
 </section>;
}
