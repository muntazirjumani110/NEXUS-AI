// Browser inference of original synthetic RandomForestClassifier export.
// The estimator receives float32 inputs as scikit-learn does.
export const FIELDS=[
 ['study_hours_per_day','Study hours per day',12,.5],
 ['attendance_percent','Attendance (%)',100,1],
 ['previous_marks_percent','Previous test marks (%)',100,1],
 ['assignment_completion_percent','Assignments completed (%)',100,1],
];
export function verifyForest(m){
 if(!m||m.version!==1||m.synthetic_demo!==true||m.classes?.join(',')!=='0,1'||m.features?.join(',')!==FIELDS.map(x=>x[0]).join(',')||!Array.isArray(m.trees)||m.trees.length!==120)throw Error('Invalid ML demo export.');
 let nodes=0;
 for(const t of m.trees){
  if(!Array.isArray(t)||!t.length||t.length>100000)throw Error('Invalid tree length.');
  nodes+=t.length;if(nodes>1000000)throw Error('ML model too large.');
  for(const [i,n] of t.entries()){
   if(!Array.isArray(n)||n.length!==5||!n.every(Number.isFinite))throw Error('Invalid tree node.');
   const [feature,threshold,left,right,p]=n;
   if(left===-1&&right===-1){if(p<0||p>1)throw Error('Invalid leaf probability.')}
   else if(!Number.isInteger(feature)||feature<0||feature>3||!Number.isInteger(left)||!Number.isInteger(right)||left<=i||right<=i||left>=t.length||right>=t.length)throw Error('Invalid tree branch.');
  }
 }
 return m;
}
export function predictRaw(m,values){
 if(!Array.isArray(values)||values.length!==4||values.some((v,i)=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>FIELDS[i][2]))throw Error('Input outside valid simulation range.');
 const x=values.map(Math.fround);let total=0;
 for(const tree of m.trees){
  let i=0;
  for(let steps=0;steps<=tree.length;steps++){
   const [f,threshold,left,right,p]=tree[i];
   if(left===-1&&right===-1){total+=p;break}
   i=x[f]<=threshold?left:right;
   if(steps===tree.length)throw Error('Invalid tree traversal.');
  }
 }
 return total/m.trees.length;
}
export function simulate(m,values){
 const raw=predictRaw(m,values);
 const score=Math.round(raw*1000)/10;
 const [study,attendance,marks,assignments]=values;
 const observations=[];
 if(attendance<75)observations.push('Low fictional attendance input');
 if(marks<50)observations.push('Fictional previous score below 50%');
 if(study<2)observations.push('Low fictional study hours input');
 if(assignments<60)observations.push('Low fictional assignment completion input');
 return {score,observations:observations.length?observations:['No obvious low-input indicators from supplied fictional numbers']};
}
