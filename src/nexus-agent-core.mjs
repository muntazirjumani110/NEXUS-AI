// NEXUS AI agent tools. Browser-only, read-only school analytics and anonymous dataset analysis.
// No fetch, external API, storage, eval, or attendance mutation in this module.
const maxRows=5000,maxCols=40,maxChars=2_000_000;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const avg=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const num=x=>typeof x==='string'&&x.trim()!==''&&Number.isFinite(Number(x))&&Math.abs(Number(x))<=1e12?Number(x):null;
const rounded=x=>finite(x)?Math.round(x*100)/100:null;
const stats=a=>{
 if(!a.length)return {n:0,mean:null,min:null,max:null,sd:null,median:null};
 const sorted=[...a].sort((x,y)=>x-y),mean=avg(a);
 return {n:a.length,mean:rounded(mean),min:sorted[0],max:sorted.at(-1),sd:rounded(Math.sqrt(avg(a.map(x=>(x-mean)**2)))),median:rounded((sorted[Math.floor((a.length-1)/2)]+sorted[Math.floor(a.length/2)])/2)};
};
export function schoolReport(data,selectedClass=''){
 const byId=new Map();
 for(const s of data?.roster||[])if(s?.student_id&&(!selectedClass||s.class_code===selectedClass)&&!byId.has(s.student_id))byId.set(s.student_id,{id:s.student_id,present:0,late:0,absent:0,scores:[]});
 const seen=new Set(),days=new Map(),scores=[];
 for(const a of data?.attendance||[]){
  const s=byId.get(a.student_id),key=a.student_id+'|'+a.attendance_date;
  if(!s||!['present','late','absent'].includes(a.status)||!/^\d{4}-\d{2}-\d{2}$/.test(a.attendance_date)||seen.has(key))continue;
  seen.add(key);s[a.status]++;
  const d=days.get(a.attendance_date)||{date:a.attendance_date,present:0,late:0,absent:0};d[a.status]++;days.set(a.attendance_date,d);
 }
 const resultIds=new Set();
 for(const r of data?.results||[]){
  const s=byId.get(r.student_id),v=num(String(r.percentage??''));
  if(!s||v===null||v<0||v>100||(r.id&&resultIds.has(r.id)))continue;if(r.id)resultIds.add(r.id);s.scores.push(v);scores.push(v);
 }
 const students=[...byId.values()],present=students.reduce((n,s)=>n+s.present,0),late=students.reduce((n,s)=>n+s.late,0),absent=students.reduce((n,s)=>n+s.absent,0),total=present+late+absent;
 return {students:students.length,present,late,absent,total,attendanceRate:total?rounded(100*(present+late)/total):null,results:scores.length,average:rounded(avg(scores)),daily:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-14)};
}
export function planSchool(query){
 const q=String(query).toLowerCase();
 if(/\b(delete|remove|change|mark|save|send|publish|update|approve|predict|rank|risk|identify)\b/.test(q))return 'restricted';
 if(/attendance|present|absent|late|hazri|hazri|حاضری/.test(q))return 'attendance';
 if(/exam|result|score|grade|marks|نتیج/.test(q))return 'results';
 if(/report|overview|summary|dashboard|progress|student|class|performance/.test(q))return 'overview';
 return 'help';
}
export function schoolAnswer(tool,r){
 const f=x=>x===null?'No recorded data':x+'%';
 if(tool==='restricted')return 'The school agent is read-only. It does not change records, rank students, predict individual outcomes, send messages or approve requests.';
 if(tool==='help')return 'Ask about attendance, exam results, or overall progress. For general AI questions, use the AI Guidance button.';
 if(tool==='attendance')return `Recorded attendance: ${f(r.attendanceRate)}. Present: ${r.present}; late: ${r.late}; absent: ${r.absent}; total recorded rows: ${r.total}. Unrecorded days are not counted as absent.`;
 if(tool==='results')return `Recorded exam results: ${r.results}. Average score: ${f(r.average)}. Only submitted results in your authorized loaded records are included.`;
 return `Authorized students: ${r.students}. Recorded attendance: ${f(r.attendanceRate)} (${r.total} rows). Average exam score: ${f(r.average)} (${r.results} results).`;
}
// RFC-style quoted CSV parser with bounded cells, rows, columns and input size.
export function parseCSV(input){
 if(typeof input!=='string'||!input.trim()||input.length>maxChars)throw Error('Choose a non-empty CSV under 2 MB.');
 const rows=[];let row=[],cell='',inQuote=false,closed=false;
 const add=()=>{if(cell.length>1000)throw Error('Each cell must contain at most 1,000 characters.');row.push(cell.trim());if(row.length>maxCols)throw Error('Maximum 40 columns.');cell='';closed=false};
 const newline=()=>{add();if(row.some(Boolean))rows.push(row);row=[];if(rows.length>maxRows+1)throw Error('Maximum 5,000 data rows.');};
 const text=input.replace(/^\uFEFF/,'');
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(inQuote){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else{inQuote=false;closed=true}}else cell+=c;continue}
  if(c==='"'&&!cell&&!closed){inQuote=true;continue}
  if(c===','){add();continue}
  if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;newline();continue}
  if(closed){if(c===' '||c==='\t')continue;throw Error('Unexpected character after quoted CSV cell.')}
  if(c==='"')throw Error('Unexpected quote inside CSV cell.');
  cell+=c;
 }
 if(inQuote)throw Error('Unclosed quoted CSV cell.');
 if(cell||row.length||closed)newline();
 const head=rows.shift();
 if(!head||head.length<2||head.some(x=>!x)||new Set(head.map(x=>x.toLowerCase())).size!==head.length)throw Error('Use at least two distinct, named columns.');
 if(!rows.length||rows.some(r=>r.length!==head.length))throw Error('CSV rows must have the same number of columns as the header.');
 return {head,rows};
}
const privateHead=/\b(name|email|phone|address|cnic|passport|password|secret|token|student|patient|person|roll|identity|birth|id)\b/i;
const privateCell=/[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b\d{5}-\d{7}-\d\b|\b03\d{9}\b|\b(?:gsk_|sb_secret_|sk-)[\w-]{10,}/i;
export function checkDataset(dataset){
 // This is an additional guard, not a claim of automatic anonymization.
 if(dataset.head.some(x=>privateHead.test(x.replace(/_/g,' ')))||dataset.rows.some(r=>r.some(x=>privateCell.test(x))))throw Error('Remove personal or credential fields. Use anonymous, non-personal datasets only.');
 return dataset;
}
export function cleanDataset(dataset,removeDuplicates){
 let duplicates=0,missing=0;const seen=new Set(),rows=[];
 for(const row of dataset.rows){const key=JSON.stringify(row);if(seen.has(key)){duplicates++;if(removeDuplicates)continue;}seen.add(key);rows.push(row);missing+=row.filter(x=>x==='').length;}
 return {head:dataset.head,rows,duplicates,missing,removed:removeDuplicates?duplicates:0};
}
export function explore(dataset){
 const {head,rows}=dataset;
 const columns=head.map((name,i)=>{
  const vals=rows.map(r=>r[i]),numbers=vals.map(num).filter(x=>x!==null),nonempty=vals.filter(x=>x!=='');
  return {index:i,name,missing:vals.length-nonempty.length,unique:new Set(nonempty).size,numeric:numbers.length>0&&numbers.length===nonempty.length,...stats(numbers)};
 });
 return {rows:rows.length,columns,numeric:columns.filter(c=>c.numeric).map(c=>c.index)};
}
export function analyzeColumn(dataset,index){
 const values=dataset.rows.map(r=>num(r[index])).filter(x=>x!==null);
 if(values.length<2)throw Error('Choose a numeric column with at least two values.');
 const min=Math.min(...values),max=Math.max(...values),width=(max-min)/8||1,bins=Array.from({length:8},(_,i)=>({label:rounded(min+i*width),count:0}));
 for(const v of values)bins[Math.min(7,Math.floor((v-min)/width))].count++;
 const mean=avg(values),sd=Math.sqrt(avg(values.map(v=>(v-mean)**2)));
 return {...stats(values),bins,unusual:sd?values.filter(v=>Math.abs(v-mean)>3*sd).length:0};
}
export function correlate(dataset,a,b){
 const rows=dataset.rows.map(r=>[num(r[a]),num(r[b])]).filter(r=>r.every(x=>x!==null));
 if(rows.length<3)return null;
 const mx=avg(rows.map(r=>r[0])),my=avg(rows.map(r=>r[1])),xx=rows.reduce((s,r)=>s+(r[0]-mx)**2,0),yy=rows.reduce((s,r)=>s+(r[1]-my)**2,0);
 return xx&&yy?rounded(rows.reduce((s,r)=>s+(r[0]-mx)*(r[1]-my),0)/Math.sqrt(xx*yy)):null;
}
export function forecast(dataset,index){
 const vals=dataset.rows.map(r=>num(r[index]));
 if(vals.length<12||vals.some(x=>x===null))throw Error('Forecast requires an ordered numeric series with at least 12 complete rows.');
 const split=Math.floor(vals.length*.8),train=vals.slice(0,split),test=vals.slice(split);
 function fit(a){const mx=(a.length-1)/2,my=avg(a),den=a.reduce((s,_,i)=>s+(i-mx)**2,0);const slope=den?a.reduce((s,v,i)=>s+(i-mx)*(v-my),0)/den:0;return {b:my-slope*mx,slope};}
 const m=fit(train),full=fit(vals);
 return {train:train.length,test:test.length,mae:rounded(avg(test.map((y,i)=>Math.abs(y-m.b-m.slope*(i+split))))),next:Array.from({length:5},(_,i)=>rounded(full.b+full.slope*(vals.length+i)))};
}
function seedShuffle(rows){let seed=2077;const a=[...rows];for(let i=a.length-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=seed%(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
export function trainModels(dataset,target,features,kind){
 if(!['classification','regression'].includes(kind)||!Number.isInteger(target)||!Array.isArray(features)||!features.length||features.length>12||features.includes(target)||new Set(features).size!==features.length)throw Error('Choose a target and 1–12 distinct numeric features.');
 const rows=dataset.rows.map(r=>({x:features.map(i=>num(r[i])),y:kind==='regression'?num(r[target]):r[target]})).filter(r=>r.x.every(x=>x!==null)&&r.y!==null&&r.y!=='');
 if(rows.length<30)throw Error('At least 30 complete rows are required after dropping missing values.');
 // Remove repeated feature vectors from the model dataset to avoid duplicate leakage.
 const unique=new Map();for(const r of rows){const k=JSON.stringify(r.x);if(!unique.has(k))unique.set(k,r);else if(unique.get(k)&&unique.get(k).y!==r.y)unique.set(k,null);}
 const clean=[...unique.values()].filter(Boolean);
 if(clean.length<30)throw Error('At least 30 unique, consistent feature vectors are required.');
 let train=[],test=[];
 if(kind==='classification'){
  const groups=new Map();for(const r of clean){const g=groups.get(r.y)||[];g.push(r);groups.set(r.y,g);}
  if(groups.size<2||groups.size>10||[...groups.values()].some(x=>x.length<5))throw Error('Choose 2–10 classes with at least five unique complete rows per class.');
  for(const g of groups.values()){const a=seedShuffle(g),n=Math.max(1,Math.floor(a.length*.2));test.push(...a.slice(0,n));train.push(...a.slice(n));}
 }else{const a=seedShuffle(clean);const n=Math.max(1,Math.floor(a.length*.2));test=a.slice(0,n);train=a.slice(n);}
 const means=features.map((_,j)=>avg(train.map(r=>r.x[j])));
 const scales=features.map((_,j)=>Math.sqrt(avg(train.map(r=>(r.x[j]-means[j])**2)))||1);
 const transform=x=>x.map((v,j)=>(v-means[j])/scales[j]);
 const tx=train.map(r=>({...r,x:transform(r.x)})),vx=test.map(r=>({...r,x:transform(r.x)}));
 let model,metrics;
 if(kind==='classification'){
  const labels=[...new Set(tx.map(r=>r.y))],centroids=labels.map(label=>{const subset=tx.filter(r=>r.y===label);return {label,n:subset.length,center:features.map((_,j)=>avg(subset.map(r=>r.x[j])))}});
  const majority=[...centroids].sort((a,b)=>b.n-a.n)[0].label;
  const prediction=x=>centroids.reduce((best,c)=>{const d=c.center.reduce((s,v,j)=>s+(v-x[j])**2,0);return !best||d<best.d?{label:c.label,d}:best},null).label;
  const score=fn=>{const pairs=vx.map(r=>[r.y,fn(r.x)]),f1=labels.map(l=>{const tp=pairs.filter(([a,b])=>a===l&&b===l).length,fp=pairs.filter(([a,b])=>a!==l&&b===l).length,fn=pairs.filter(([a,b])=>a===l&&b!==l).length;return 2*tp/(2*tp+fp+fn||1)});return {accuracy:rounded(100*avg(pairs.map(([a,b])=>a===b?1:0))),macroF1:rounded(avg(f1)),confusion:labels.map(a=>labels.map(b=>pairs.filter(([x,y])=>x===a&&y===b).length))};};
  metrics=[{name:'Majority baseline',...score(()=>majority)},{name:'Nearest centroid',...score(prediction)}];model={type:'nearest-centroid',labels,centroids,majority};
 }else{
  const yMean=avg(tx.map(r=>r.y)),yScale=Math.sqrt(avg(tx.map(r=>(r.y-yMean)**2)))||1;
  const weights=features.map(()=>0),steps=450,lr=.08/features.length;let intercept=0;
  for(let it=0;it<steps;it++){let b=0;const g=features.map(()=>0);for(const r of tx){const e=intercept+r.x.reduce((s,v,j)=>s+v*weights[j],0)-(r.y-yMean)/yScale;b+=e;for(let j=0;j<g.length;j++)g[j]+=e*r.x[j];}intercept-=lr*b/tx.length;for(let j=0;j<g.length;j++)weights[j]-=lr*(g[j]/tx.length+.01*weights[j]);}
  const predict=x=>yMean+yScale*(intercept+x.reduce((s,v,j)=>s+v*weights[j],0)),testMean=avg(vx.map(r=>r.y)),total=vx.reduce((s,r)=>s+(r.y-testMean)**2,0);
  const score=fn=>{const errors=vx.map(r=>r.y-fn(r.x));return {mae:rounded(avg(errors.map(Math.abs))),rmse:rounded(Math.sqrt(avg(errors.map(e=>e*e)))),r2:total?rounded(1-errors.reduce((s,e)=>s+e*e,0)/total):null};};
  metrics=[{name:'Mean baseline',...score(()=>yMean)},{name:'Ridge linear regression',...score(predict)}];model={type:'ridge-linear',weights,intercept,yMean,yScale};
 }
 return {kind,train:train.length,test:test.length,excluded:dataset.rows.length-clean.length,metrics,model:{...model,features:features.map(i=>dataset.head[i]),target:dataset.head[target],means,scales},labels:model.labels||null};
}
export function safeCSV(rows){return rows.map(row=>row.map(x=>{let s=String(x??'');if(/^[\s]*[=+\-@]/.test(s)&&!/^[-+]?\d+(?:\.\d+)?$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(',')).join('\r\n');}
export function sampleCSV(){const rows=[['units','price','ad_spend','revenue','segment']];for(let i=0;i<150;i++){const units=10+i%37,price=12+(i%11)*2,ad=5+(i*7)%45;rows.push([units,price,ad,units*price+ad*2,units>26?'high':'standard']);}return safeCSV(rows);}
