// Bounded live verification trace. It uses a fictional student, an isolated
// storage directory and the server's own credentials. Nothing secret is printed:
// only counts, timings and receipt state names are recorded.
import {writeFile} from 'node:fs/promises';

const base=process.env.TRACE_BASE||'http://127.0.0.1:3002';
const boundMs=Number(process.env.TRACE_BOUND_MS||150000);
const out=process.env.TRACE_OUT||'artifacts/verification-trace.json';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const started=Date.now();
const profile={name:'Fictional Trace Student',degree:'B.Tech Computer Science',target_degree:'Master of Computer Science',countries:'Canada',budget:'partial',intake:'Fall 2027',cgpa:'8.4 / 10',nationality:'India',language_scores:'IELTS 7.5',graduation:'June 2027',interests:'machine learning, data systems'};

const created=await fetch(base+'/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile})});
if(!created.ok)throw new Error(`Session creation failed (${created.status})`);
const session=await created.json();
const sessionId=session.sessionId;
const research=await fetch(base+'/api/research',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId})});
if(!research.ok)throw new Error(`Research start failed (${research.status}): ${await research.text()}`);

const marks={firstLead:null,firstReviewed:null,firstVerified:null,firstRecommendation:null,summary:null};
let last={leads:0,reviewed:0,verified:0,recommended:0,stage:null,status:null};
let summaryText=null;
while(Date.now()-started<boundMs){
  const response=await fetch(`${base}/api/sessions/${sessionId}`);
  if(!response.ok){await sleep(700);continue;}
  const state=await response.json();
  const leads=state.run?.discovered?.length||state.run?.candidates?.length||0;
  const reviewed=(state.opportunities||[]).filter(item=>item.integrity_checked===true).length;
  const verified=(state.opportunities||[]).filter(item=>item.integrity_checked===true&&['Verified','Verified (with note)'].includes(item.claims?.funding?.status)&&['Verified','Verified (with note)'].includes(item.claims?.deadline?.status)).length;
  const recommended=(state.opportunities||[]).filter(item=>item.recommended).length;
  const elapsed=Date.now()-started;
  if(marks.firstLead===null&&leads)marks.firstLead=elapsed;
  if(marks.firstReviewed===null&&reviewed)marks.firstReviewed=elapsed;
  if(marks.firstVerified===null&&verified)marks.firstVerified=elapsed;
  if(marks.firstRecommendation===null&&recommended)marks.firstRecommendation=elapsed;
  last={leads,reviewed,verified,recommended,stage:state.run?.stage||null,status:state.run?.status||null};
  const latestMessage=(state.messages||[]).filter(message=>message.status&&/^\*\*/.test(message.content||'')).at(-1);
  if(latestMessage&&marks.summary===null){marks.summary=elapsed;summaryText=latestMessage.content.slice(0,1200);}
  if(state.run?.pipeline?.finished)break;
  await sleep(750);
}

const final=await (await fetch(`${base}/api/sessions/${sessionId}`)).json();
const receipts=Object.entries(final.run?.pipeline?.checks||{}).map(([url,receipt])=>({url,state:receipt.state,checked:!!receipt.checked,spentMs:receipt.spentMs||0,timing:receipt.timing||null}));
const artifact={
  checkedAt:new Date().toISOString(),liveProviders:true,fictionalStudentOnly:true,isolatedStorage:true,credentialsLogRedacted:true,
  boundMs,elapsedMs:Date.now()-started,marks,
  visibleAtBound:last,
  finished:Boolean(final.run?.pipeline?.finished),
  perCandidate:receipts,
  // The pipeline checks candidates one at a time, so a later candidate's wait
  // is the work done before it. Report the first and longest wait, not a sum.
  totals:{candidates:receipts.length,checked:receipts.filter(item=>item.checked).length,officialReadMs:receipts.reduce((sum,item)=>sum+(item.timing?.officialReadMs||0),0),detailReadMs:receipts.reduce((sum,item)=>sum+(item.timing?.detailReadMs||0),0),extractionMs:receipts.reduce((sum,item)=>sum+(item.timing?.extractionMs||0),0),criticMs:receipts.reduce((sum,item)=>sum+(item.timing?.criticMs||0),0),queueWaitFirstCandidateMs:receipts[0]?.timing?.waitMs||0,queueWaitLongestMs:Math.max(0,...receipts.map(item=>item.timing?.waitMs||0))},
  summarySample:summaryText,
  note:'Live provider timings. Not comparable to the deterministic simulated timings in the backend regression tests.',
};
await writeFile(out,JSON.stringify(artifact,null,2));
console.log(JSON.stringify({marks,visibleAtBound:last,finished:artifact.finished,totals:artifact.totals,artifact:out},null,2));
