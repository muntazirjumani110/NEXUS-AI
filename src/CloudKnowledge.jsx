/** Cloud adaptation of the original Knowledge Assistant layout. */
import React,{useEffect,useRef,useState} from 'react';
import {BookOpen,ArrowLeft,Send,FileText,Trash2} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import './studio.css';
import {DEMO_DOCUMENTS,chunkText,retrieve} from './knowledge-index.js';
import {isLinkedStudio} from './cloud-studio.js';
import {askKnowledge} from './cloud-knowledge.js';

export default function CloudKnowledge({role,session,accessKey,onClose}){
 const [docs,setDocs]=useState(()=>DEMO_DOCUMENTS),[selected,setSelected]=useState('all');
 const [question,setQuestion]=useState(''),[answer,setAnswer]=useState(''),[sources,setSources]=useState([]),[notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false),[consent,setConsent]=useState(false);
 const active=useRef(null),lock=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;active.current?.abort();active.current=null}},[]);
 function reset(){setAnswer('');setSources([]);setNotice('')}
 async function upload(e){
  const file=e.target.files?.[0];e.target.value='';
  if(!file||lock.current||!consent)return;
  if(docs.filter(d=>!d.builtin).length>=8){setNotice('Maximum eight temporary documents.');return}
  if(!/\.(txt|md)$/i.test(file.name)||file.size>400000){setNotice('Choose a TXT or Markdown file under 400 KB. PDF upload is pending.');return}
  lock.current=true;setBusy(true);reset();
  try{
   const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
   if(/\u0000/.test(text))throw Error('Choose a plain UTF-8 educational text file.');
   const chunks=chunkText(text),id=crypto.randomUUID(),title=file.name.slice(0,160);
   if(!alive.current)return;
   setDocs(old=>[...old,{id,title,chunks,builtin:false}]);setSelected(id);setNotice('Document indexed: '+chunks.length+' excerpts. Session memory only.');
  }catch(err){if(alive.current)setNotice(err.message)}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 function remove(doc){if(lock.current||doc.builtin||!window.confirm('Remove this temporary document?'))return;setDocs(old=>old.filter(d=>d.id!==doc.id));setSelected(old=>old===doc.id?'all':old);reset()}
 async function ask(e){
  e.preventDefault();const q=question.trim();if(!q||lock.current)return;
  if(!(isLinkedStudio()?['admin','teacher','student','parent']:['admin','teacher']).includes(role)||!consent){setNotice('Confirm educational-only content before asking.');return}
  reset();
  const retrieved=retrieve(docs,selected,q);
  if(!retrieved.length){setNotice('No relevant excerpt found. Select another source or rephrase. No AI request sent.');return}
  lock.current=true;setBusy(true);setSources(retrieved);
  const ctrl=active.current=new AbortController();
  try{const text=await askKnowledge(session,accessKey,q,retrieved,ctrl.signal);if(alive.current&&active.current===ctrl&&!ctrl.signal.aborted)setAnswer(text)}
  catch(err){if(alive.current&&active.current===ctrl)setNotice(ctrl.signal.aborted?'Stopped waiting. Quota may already have been used.':err.message)}
  finally{if(active.current===ctrl){active.current=null;lock.current=false;if(alive.current)setBusy(false)}}
 }
 return <section className="nxstudio">
  <header><BookOpen/><strong>Knowledge Assistant</strong><small>{role.toUpperCase()}</small><button disabled={busy} onClick={onClose}><ArrowLeft size={15}/> AI Studio</button></header>
  <div style={{padding:16}}>
   <h2>Knowledge Base</h2>
   <p className="muted small">Online educational workspace · English. Built-in NEXUS guides and reviewed educational text. Documents are indexed in browser memory; only selected excerpts and your question are sent to Cloudflare. No student records, grades, faces, credentials or confidential information.</p>
   <label style={{display:'block'}}><input type="checkbox" checked={consent} disabled={busy} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked){setDocs(DEMO_DOCUMENTS);setSelected('all');reset()}}}/> I confirm the question and documents contain non-sensitive educational material.</label>
   <input type="file" aria-label="Upload educational document" accept=".txt,.md" disabled={busy||!consent} onChange={upload}/>
   <p className="muted small">TXT, Markdown · Up to 400 KB / 100,000 characters. Temporary documents clear when you leave Knowledge Assistant. PDF and shared cloud documents are pending; original local features are unchanged.</p>
   <div style={{maxHeight:240,overflow:'auto'}}>
    {docs.map(d=><div key={d.id} style={{display:'flex',gap:8,alignItems:'center',padding:'8px 0',borderBottom:'1px solid #e4e8ee'}}><FileText size={16}/><button type="button" disabled={busy} onClick={()=>{setSelected(d.id);reset()}} style={{flex:1,textAlign:'left',overflowWrap:'anywhere'}}>{d.title} <small>· {d.builtin?'NEXUS guide':'Session only'} · {d.chunks.length} excerpts</small></button>{!d.builtin&&<button type="button" disabled={busy} aria-label={'Remove '+d.title} onClick={()=>remove(d)}><Trash2 size={15}/></button>}</div>)}
   </div>
   <form onSubmit={ask}>
    <label>Select knowledge source <select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);reset()}}><option value="all">All accessible sources</option>{docs.map(d=><option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
    <div className="nxtools">{['Who is the NEXUS AI project team?','How do I use QR attendance?','Summarize the selected document','Create 5 MCQs from the selected document','Prepare a lesson plan from the selected document'].map(q=><button key={q} type="button" disabled={busy} onClick={()=>setQuestion(q)}>{q}</button>)}</div>
    <textarea maxLength={1500} aria-label="Knowledge question" disabled={busy} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask about a document in English."/>
    <div className="nxtools"><button className="nxsend" disabled={busy||!question.trim()||!consent}><Send size={15}/> Ask Knowledge Assistant</button>{busy&&active.current&&<button type="button" onClick={()=>active.current?.abort()}>Stop waiting</button>}</div>
   </form>
   <p className="muted small">Browser TF-IDF keyword-vector retrieval. Up to four excerpts per answer; a summary or MCQ may cover only retrieved excerpts. Verify model references against the source text below.</p>
   {busy&&<p role="status">Processing...</p>}{notice&&<p role="status">{notice}</p>}
   {answer&&<article className="assistant" style={{border:'1px solid #e4e8ee',padding:14,borderRadius:12,marginTop:14}}><div className="nxmarkdown"><ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={{img:()=>null,a:({children})=><span>{children}</span>}}>{answer}</ReactMarkdown></div><div className="nxtools"><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(answer);setNotice('Copied.')}catch{setNotice('Select answer to copy.')}}}>Copy answer</button></div></article>}
   {sources.length>0&&<div><h3>Retrieved Sources</h3>{sources.map(s=><details key={s.ref} style={{padding:8,borderBottom:'1px solid #e4e8ee'}}><summary>{s.ref} · {s.title} · Excerpt {s.part}</summary><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{s.text}</p></details>)}</div>}
  </div>
 </section>
}
