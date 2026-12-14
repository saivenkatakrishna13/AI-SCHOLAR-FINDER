// Regression coverage for the four reported backend defects, exercised through
// the same HTTP routes and event stream the student uses. Providers are stubbed
// deterministically; storage is a temporary directory.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const directory=await mkdtemp(path.join(os.tmpdir(),'scholarx-regressions-'));
const probe=net.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
process.env.TETRA_DATA_DIR=directory;
// Keep the imported module from opening its own listener; the test owns one.
process.env.VERCEL='1';
process.env.PORT=String(port);
process.env.HOST='127.0.0.1';
process.env.GROQ_KEYS='synthetic-pool-key-a,synthetic-pool-key-b';
for(const role of ['MIRA','ARJUN','NOVA','SAGE','LEO'])process.env[`GROQ_API_KEY_${role}`]='';
delete process.env.GROQ_API_KEY;
delete process.env.TAVILY_API_KEY;delete process.env.SERPER_API_KEY;delete process.env.BRAVE_SEARCH_API_KEY;
delete process.env.SEARCH_PROVIDER;

const realFetch=globalThis.fetch;
const {app}=await import('../server/index.js');
const {completion}=await import('../server/groq.js');
const {executeTool}=await import('../server/tools.js');
const {resetPool,poolStats,markLimited}=await import('../server/keyPool.js');
const {groqChat}=await import('../server/groqClient.js');
const {repairPriority}=await import('../server/research.js');
const {deepenReview}=await import('../server/research-details.js');
const {orderedPipeline}=await import('../server/pipeline-state.js');
const {sessionFor,saveSession}=await import('../server/store.js');
const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{server.close();await rm(directory,{recursive:true,force:true});});

async function api(pathname,{method='GET',body,headers={}}={}){
  const response=await realFetch(base+pathname,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
  const text=await response.text();let json=null;try{json=JSON.parse(text);}catch{/* stream or empty */}
  return {status:response.status,json,text,response};
}
async function seed(id,state){await writeFile(path.join(directory,`${id}.json`),JSON.stringify({profile:{},documents:[],messages:[],events:[],opportunities:[],draft:'',run:null,facts:[],createdAt:Date.now(),profileRevision:1,...state}));}
const ok=payload=>new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json'}});
const plan=()=>ok({choices:[{message:{content:'{"speaker":"mira","task":"Reply helpfully.","profile":{},"question_key":null,"action":"none"}'}}]});
let provider=plan;
globalThis.fetch=async(...args)=>provider(...args);
const restoreProvider=()=>{provider=plan;};

async function readTurn(response,{onEvent}={}){
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',frames=[];
  for(;;){const{value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const packets=buffer.split('\n\n');buffer=packets.pop();
    for(const packet of packets){const line=packet.split('\n').find(l=>l.startsWith('data: '));if(!line)continue;const event=JSON.parse(line.slice(6));frames.push(event);onEvent?.(event);if(event.type==='done'){await reader.cancel();return frames;}}}
  return frames;
}

const conflictId='fictional-conflict-student-1';
test('a saved CGPA conflict receives a specific persisted correction through POST /api/chat',async()=>{
  restoreProvider();
  await seed(conflictId,{profile:{name:'Fictional Conflict Student',degree:'B.Tech Computer Science',target_degree:'Master of Computer Science',cgpa:'8.0 / 10'},
    documents:[{id:'doc-fixture',name:'fictional-transcript.txt',size:180,characters:180,parsing:{method:'Text'},text:'Fictional transcript for testing. CGPA: 8.5 / 10.'}],
    documentProfileFields:{cgpa:'8.0 / 10'},
    profileConflicts:[{key:'cgpa',profile_value:'8.0 / 10',document_value:'8.5 / 10',source:'fictional-transcript.txt',quote:'CGPA: 8.5 / 10'}],
    intake:{active:true,requestedResearch:true,missing:['countries'],updatedAt:Date.now()},pendingQuestion:'countries'});
  const started=Date.now();let firstAnswerAt=null;
  const response=await realFetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:conflictId,message:'The correct value is 8.5',history:[]})});
  const frames=await readTurn(response,{onEvent:event=>{if(!firstAnswerAt&&event.type==='message')firstAnswerAt=Date.now()-started;}});
  const answers=frames.filter(event=>event.type==='message');
  assert.ok(answers.length>=1,'the chat turn must answer, not emit typing/done only');
  const content=answers[0].message.content;
  assert.match(content,/8\.5/,'the answer names the corrected value');
  assert.match(content,/fictional-transcript\.txt|document|transcript/i,'the answer names the document that supports it');
  assert.doesNotMatch(content,/^(thanks, that helps|i need a little more information)/i,'a generic acknowledgement is not an answer');
  assert.ok(firstAnswerAt!==null&&firstAnswerAt<3000,`first useful answer took ${firstAnswerAt}ms`);
  const state=await api(`/api/sessions/${conflictId}`);
  assert.equal(state.json.profile.cgpa,'8.5 / 10','the supported correction is saved');
  assert.ok(state.json.messages.some(message=>/8\.5/.test(message.content)),'the answer is persisted');
  assert.equal(state.json.profileConflicts.length,0,'the resolved conflict is cleared');
  console.log(`MEASURE chat first useful answer (conflict correction): ${firstAnswerAt}ms`);
});

const emptyProviderId='fictional-empty-provider-1';
test('empty provider output still produces a persisted answer with the next step',async()=>{
  await seed(emptyProviderId,{profile:{name:'Fictional Empty Provider',degree:'B.Des',target_degree:'Master of Design',countries:'Finland'},intake:{active:false},pendingQuestion:null});
  provider=async()=>ok({choices:[{message:{content:''}}]});
  const response=await realFetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:emptyProviderId,message:'Which country should I focus on?',history:[]})});
  const frames=await readTurn(response);
  const answers=frames.filter(event=>event.type==='message');
  restoreProvider();
  assert.ok(answers.length>=1,'an empty model output must not end the turn silently');
  assert.match(answers[0].message.content,/empty/i);
  assert.match(answers[0].message.content,/send|retry/i,'the answer gives the next step');
  const state=await api(`/api/sessions/${emptyProviderId}`);
  assert.ok(state.json.messages.some(message=>/empty/i.test(message.content)),'the failure answer is persisted');
});

const malformedId='fictional-malformed-intake-1';
test('unreadable intake JSON still produces a persisted answer',async()=>{
  await seed(malformedId,{profile:{name:'Fictional Malformed',degree:'B.Sc Physics'},intake:{active:true,requestedResearch:true,missing:['target_degree'],updatedAt:Date.now()},pendingQuestion:'target_degree'});
  provider=async()=>ok({choices:[{message:{content:'this is not json at all'}}]});
  const response=await realFetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:malformedId,message:'I want to study astrophysics next.',history:[]})});
  const frames=await readTurn(response);
  const answers=frames.filter(event=>event.type==='message');
  restoreProvider();
  assert.ok(answers.length>=1,'malformed JSON must not end the turn silently');
  assert.match(answers[0].message.content,/readable|could not read|malformed|JSON/i);
  const state=await api(`/api/sessions/${malformedId}`);
  assert.ok(state.json.messages.some(message=>/readable|could not read|malformed|JSON/i.test(message.content)));
});

const toolRoundsId='fictional-tool-rounds-1';
test('exhausted tool rounds still produce a persisted answer',async()=>{
  await seed(toolRoundsId,{profile:{name:'Fictional Tool Rounds',degree:'B.Sc Physics',target_degree:'M.Sc Physics',countries:'Germany'},intake:{active:false},pendingQuestion:null});
  let calls=0;
  provider=async(_url,options)=>{
    calls++;const body=JSON.parse(options.body||'{}');
    if(body.response_format)return ok({choices:[{message:{content:'{"speaker":"arjun","task":"Answer the student.","profile":{},"question_key":null,"action":"none"}'}}]});
    return ok({choices:[{message:{content:'',tool_calls:[{id:`call-${calls}`,type:'function',function:{name:'read_documents',arguments:'{}'}}]}}]});
  };
  const response=await realFetch(base+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:toolRoundsId,message:'Please check my documents again.',history:[]})});
  const frames=await readTurn(response);
  const answers=frames.filter(event=>event.type==='message');
  restoreProvider();
  assert.ok(answers.length>=1,'an exhausted tool budget must not end the turn silently');
  assert.match(answers[0].message.content,/tool|round|budget/i);
  assert.ok(calls>=13,`expected the tool rounds to be attempted, saw ${calls} provider calls`);
  const state=await api(`/api/sessions/${toolRoundsId}`);
  assert.ok(state.json.messages.some(message=>/tool|round|budget/i.test(message.content)));
});

test('two pooled credentials run concurrent same-model completions in parallel',async()=>{
  process.env.GROQ_KEYS='synthetic-pool-key-a,synthetic-pool-key-b';resetPool();
  const original=globalThis.fetch;let releaseFirst;const held=new Promise(resolve=>{releaseFirst=resolve;});
  let startedFirst;const firstStarted=new Promise(resolve=>{startedFirst=resolve;});
  const seen=[];
  globalThis.fetch=async(_url,options)=>{
    const authorization=options.headers.Authorization;seen.push(authorization);
    if(seen.length===1){startedFirst();await held;}
    return ok({choices:[{message:{content:'ok'}}]});
  };
  try{
    const first=completion([{role:'user',content:'First independent request.'}],{agent:'nova',modelOverride:'pool-concurrency-model',maxTokens:40});
    await firstStarted;
    const began=Date.now();
    const second=await completion([{role:'user',content:'Second independent request.'}],{agent:'nova',modelOverride:'pool-concurrency-model',maxTokens:40,signal:AbortSignal.timeout(1500)});
    const waited=Date.now()-began;
    assert.equal(second.content,'ok','the second request must not queue behind the first');
    assert.equal(seen.length,2,'the second request reached the provider before the first was released');
    assert.notEqual(seen[0],seen[1],'each concurrent request used a different pooled credential');
    console.log(`MEASURE second pooled completion reached provider after ${waited}ms while the first was held open`);
    releaseFirst();assert.equal((await first).content,'ok');
  }finally{releaseFirst();globalThis.fetch=original;resetPool();}
});

test('duplicate pooled credentials are deduplicated and attempts stay bounded',async()=>{
  process.env.GROQ_KEYS='dup-key,dup-key,other-key';resetPool();
  assert.equal(poolStats().size,2,'repeated credentials count once');
  const original=globalThis.fetch;const used=[];
  globalThis.fetch=async(_url,options)=>{used.push(options.headers.Authorization);return new Response(JSON.stringify({error:{message:'Rate limit reached: requests per minute'}}),{status:429,headers:{'retry-after':'0.2'}});};
  try{
    const response=await groqChat({model:'test-model',messages:[{role:'user',content:'x'}]});
    assert.equal(response.status,429);
    assert.equal(used.length,4,'groqChat tries each unique credential twice');
    assert.deepEqual(used,['Bearer dup-key','Bearer other-key','Bearer dup-key','Bearer other-key']);
  }finally{globalThis.fetch=original;resetPool();}
});

test('pool cancellation during cooldown stops promptly',async()=>{
  process.env.GROQ_KEYS='cancel-key-a,cancel-key-b';resetPool();
  const original=globalThis.fetch;let calls=0;
  globalThis.fetch=async()=>{calls++;return ok({choices:[{message:{content:'ok'}}]});};
  try{
    markLimited(0,'30');markLimited(1,'30');
    const controller=new AbortController();const began=Date.now();
    const pending=groqChat({model:'test-model',messages:[{role:'user',content:'x'}]},{signal:controller.signal});
    setTimeout(()=>controller.abort(),40);
    await assert.rejects(pending,{name:'AbortError'});
    const waited=Date.now()-began;
    assert.ok(waited<1000,`cancellation waited ${waited}ms behind a 30s cooldown`);
    assert.equal(calls,0,'no upstream call happens while both credentials are cooling');
    assert.ok(poolStats().coolingDownMs.every(ms=>ms>0),'Retry-After cooldowns remain in force');
  }finally{globalThis.fetch=original;resetPool();}
});

test('upstream attempts across both retry layers stay bounded',async()=>{
  process.env.GROQ_KEYS='attempt-key-a,attempt-key-b';resetPool();
  const original=globalThis.fetch;let attempts=0;
  globalThis.fetch=async()=>{attempts++;return new Response(JSON.stringify({error:{message:'Rate limit reached: requests per minute'}}),{status:429,headers:{'retry-after':'0.2'}});};
  try{
    await assert.rejects(completion([{role:'user',content:'x'}],{agent:'nova',modelOverride:'attempt-model',maxTokens:40}),/rate limit/i);
    assert.equal(attempts,8,'two outer attempts x two rotations x two unique credentials');
    console.log(`MEASURE upstream attempts for an all-429 pooled completion: ${attempts}`);
  }finally{globalThis.fetch=original;resetPool();}
});

test('Nova falls back to stub Groq search in pool-only mode when independent search fails',async()=>{
  process.env.GROQ_KEYS='search-pool-key-a,search-pool-key-b';resetPool();
  const events=[];let searchCalls=0;
  const session={profile:{},documents:[],opportunities:[],evidence:new Map(),facts:[],messages:[],events:[]};
  const searchWorker=async()=>{throw new Error('Independent search is unavailable');};
  const searchCompletion=async(messages,options)=>{searchCalls++;assert.equal(options.agent,'nova');return {executed_tools:[{search_results:[{url:'https://example.edu/msc-funding',title:'Fictional MSc funding',content:'Fictional funding page for a master programme.'}]}]};};
  const result=await executeTool('search_web',{query:'fictional master scholarship funding'},session,event=>events.push(event),'nova',new AbortController().signal,{searchWorker,searchCompletion});
  assert.equal(searchCalls,1,'pool-only mode must still use the Groq search fallback');
  assert.match(result.provider,/Groq/);
  assert.deepEqual(result.results.map(r=>r.url),['https://example.edu/msc-funding']);
  resetPool();
});

const leadsId='fictional-leads-running-1';
test('discovered leads stay available through the API while a run is partial and unreviewed',async()=>{
  const candidates=[
    {name:'Fictional MSc Computing',university:'Fixture University',country:'Canada',url:'https://example.edu/msc-computing',reason:'Fictional lead one'},
    {name:'Fictional MSc Data Science',university:'Fixture Institute',country:'Canada',url:'https://example.edu/msc-data',reason:'Fictional lead two'}];
  await seed(leadsId,{profile:{name:'Fictional Leads Student',degree:'B.Tech',target_degree:'M.Sc Computing',countries:'Canada'},
    opportunities:[],
    run:{id:'run-leads-1',status:'running',stage:'verify',progress:30,foundCount:2,candidates,pipeline:{version:1,cursor:2,phase:'eligibility',checks:{[candidates[0].url]:{state:'pending',checked:false,fieldAttempts:{},spentMs:0},[candidates[1].url]:{state:'partial',checked:true,fieldAttempts:{},spentMs:0,reason:'Candidate time limit reached.'}},finished:false}}});
  const running=await api(`/api/sessions/${leadsId}`);
  assert.equal(running.status,200);
  assert.equal(running.json.opportunities.length,0,'no reviewed opportunity yet');
  assert.equal(running.json.run.discovered.length,2,'unreviewed leads must remain visible while research runs');
  assert.match(running.json.run.discovered[1].reason,/follow-up check|time ended/i,'an unverified lead explains what is unconfirmed');
  const {discoveryResults}=await import('../shared/discovery-results.js');
  const partialRun={...running.json.run,status:'partial',pipeline:{...running.json.run.pipeline,finished:true}};
  const visible=discoveryResults([],partialRun);
  assert.equal(visible.length,2,'a partial finish keeps the leads visible in Matches');
  assert.ok(visible.every(lead=>lead.discovery_only===true&&lead.recommended===false),'unreviewed leads are never presented as recommendations');
  assert.ok(visible.every(lead=>/^https:\/\//.test(lead.url)),'each lead keeps its official source link');
});

const replayId='fictional-events-replay-1';
test('reconnect with after=0 and Last-Event-ID=2 replays only the missing event',async()=>{
  await seed(replayId,{profile:{name:'Fictional Replay Student'},messages:[{id:'m2',agent:'nova',content:'Fictional first answer.',time:2}],events:[
    {type:'activity',sequence:1,agent:'nova',label:'Searching: fictional',time:1},
    {type:'message',sequence:2,message:{id:'m2',agent:'nova',content:'Fictional first answer.',time:2},time:2},
    {type:'run',sequence:3,run:{status:'running',stage:'discover'},time:3}]});
  const controller=new AbortController();
  const response=await realFetch(base+`/api/sessions/${replayId}/events?after=0`,{headers:{'Last-Event-ID':'2'},signal:controller.signal});
  assert.equal(response.status,200);
  let text='';
  const reader=response.body.getReader();const decoder=new TextDecoder();
  const timer=setTimeout(()=>controller.abort(),300);
  try{for(;;){const{value,done}=await reader.read();if(done)break;text+=decoder.decode(value,{stream:true});if((text.match(/data: /g)||[]).length>=1){await new Promise(resolve=>setTimeout(resolve,120));break;}}}catch{/* aborted after the replay */}
  clearTimeout(timer);controller.abort();
  const frames=text.split('\n\n').filter(packet=>packet.includes('data: ')).map(packet=>JSON.parse(packet.split('\n').find(line=>line.startsWith('data: ')).slice(6)));
  assert.deepEqual(frames.map(frame=>frame.sequence),[3],`replayed sequences: ${frames.map(frame=>frame.sequence)}`);
  assert.equal(frames.filter(frame=>frame.sequence===3).length,1,'event 3 arrives once, not twice');
  const snapshot=await api(`/api/sessions/${replayId}`);
  assert.equal(snapshot.json.cursor,3,'the snapshot cursor matches the last delivered event');
  assert.equal(snapshot.json.messages.length,1,'a reconnect does not duplicate messages');
});

const speedId='fictional-speed-gate-1';
test('a fast verified result and its leads are visible before a held slow source is released',async()=>{
  const fast={name:'Fictional Fast Programme',university:'Fixture University',country:'Canada',url:'https://example.edu/fast'},
    slow={name:'Fictional Slow Programme',university:'Fixture Institute',country:'Canada',url:'https://example.edu/slow'};
  await seed(speedId,{profile:{name:'Fictional Speed Student',degree:'B.Tech',target_degree:'M.Sc',countries:'Canada'},opportunities:[],
    run:{id:'run-speed-1',status:'running',stage:'eligibility',progress:15,queries:['fictional query'],researchBrief:{goal:'M.Sc',destinations:['Canada']},foundCount:2,candidates:[fast,slow],
      pipeline:{version:1,cursor:2,phase:'eligibility',done:{profile:true,discovery:true},started:{},finishedAgents:{},milestones:{},checks:{},repairUsed:false,toolCalls:0,maxToolCalls:100,maxTimeMs:60000,elapsedMs:0,finished:false,active:false}}});
  const session=sessionFor(speedId),events=[];
  const emit=event=>events.push({event,at:Date.now()});
  let releaseSlow;const slowHeld=new Promise(resolve=>{releaseSlow=resolve;});
  let startedSlow;const slowStarted=new Promise(resolve=>{startedSlow=resolve;});
  let released=false;
  const proof={value:'Fictional evidence',quote:'Fictional evidence sentence.',url:fast.url,status:'Verified'};
  const verified={id:'fixture-fast',name:fast.name,university:fast.university,country:'Canada',url:fast.url,integrity_checked:true,recommended:true,rank:1,eligibility:'conditional',deadline_state:'upcoming',claims:{funding:{...proof,value:'Tuition waiver',quote:'Fictional tuition waiver.'},deadline:{...proof,value:'1 May 2027',quote:'Fictional applications close 1 May 2027.'}},criteria:[{label:'Entry requirement',required:'bachelor',status:'unknown',evidence:proof}],application_steps:[],application_step_evidence:[]};
  const deps={save:()=>saveSession(session,true),profile:async()=>{},needsInput:async()=>false,discover:async()=>[],progressiveChecks:false,
    check:async candidate=>{if(candidate.url===fast.url){session.opportunities=[verified];emit({type:'opportunities',opportunities:session.opportunities});return {state:'valid'};}startedSlow();await slowHeld;released=true;return {state:'partial',reason:'Slow source held for the speed gate.'};},
    rank:async()=>{session.opportunities=[verified];},draft:async()=>{}};
  const began=Date.now();
  const running=orderedPipeline(session,emit,new AbortController().signal,deps,{});
  await slowStarted;
  let state;for(let i=0;i<80;i++){state=(await api(`/api/sessions/${speedId}`)).json;if(state.opportunities.length>0)break;await new Promise(resolve=>setTimeout(resolve,25));}
  const firstMatchAt=Date.now()-began;
  assert.equal(released,false,'the slow source is still held open');
  assert.equal(state.opportunities.length,1,'the fast verified result is visible before the slow source is released');
  assert.equal(state.run.discovered.length,2,'every discovered lead is visible while research runs');
  console.log(`MEASURE first verified match visible while a slow source is held: ${firstMatchAt}ms`);
  releaseSlow();await running;
  const summary=events.find(entry=>entry.event.type==='message'&&/^\*\*/.test(entry.event.message.content));
  assert.ok(summary,'the run ends with one summary message');
  console.log(`MEASURE final summary after the slow source released: ${summary.at-began}ms`);
});

const zeroId='fictional-zero-match-1';
test('a zero-match run explains what was checked and gives one next step',async()=>{
  await seed(zeroId,{profile:{name:'Fictional Zero Student',degree:'B.A. Music',target_degree:'M.A. Musicology',countries:'Iceland'},opportunities:[],
    run:{id:'run-zero-1',status:'running',stage:'discover',progress:15,queries:['fictional musicology masters iceland'],researchBrief:{goal:'M.A. Musicology',destinations:['Iceland']},foundCount:0,candidates:[],
      pipeline:{version:1,cursor:1,phase:'discovery',done:{profile:true},started:{},finishedAgents:{},milestones:{},checks:{},repairUsed:false,toolCalls:0,maxToolCalls:100,maxTimeMs:60000,elapsedMs:0,finished:false,active:false}}});
  const session=sessionFor(zeroId),events=[];
  const deps={save:()=>saveSession(session,true),profile:async()=>{},needsInput:async()=>false,discover:async()=>[],check:async()=>({state:'partial'}),rank:async()=>{session.opportunities=[];},draft:async()=>{},progressiveChecks:false};
  await orderedPipeline(session,event=>events.push(event),new AbortController().signal,deps,{});
  const summary=events.filter(event=>event.type==='message').at(-1).message.content;
  assert.match(summary,/I checked 1 discovery query/,'what was checked is stated');
  assert.match(summary,/M\.A\. Musicology/);assert.match(summary,/Iceland/);
  assert.match(summary,/no discovered page provided an official, reviewable programme source/,'why nothing qualified is stated');
  assert.match(summary,/Next step:/,'one relevant next step is given');
  assert.doesNotMatch(summary,/(?:\$|€|£)\s*\d|deadline is 20\d{2}/i,'no invented amount or deadline fills the empty list');
});

test('field repair runs for a suitable candidate whose evidence is one linked page away',async()=>{
  const primaryUrl='https://example.edu/msc-application',applyUrl='https://example.edu/msc-application/how-to-apply';
  const verified={value:'Fictional entry requirement',quote:'Fictional applicants need a bachelor degree.',url:primaryUrl,status:'Verified'};
  const opportunity={id:'fixture-opportunity',name:'Fictional MSc Application',university:'Fixture University',url:primaryUrl,integrity_checked:true,eligibility:'conditional',deadline_state:'upcoming',preference_mismatch:false,claims:{funding:{...verified,value:'Fictional tuition waiver',quote:'Fictional funding text.'},deadline:{...verified,value:'1 May 2027',quote:'Fictional applications close 1 May 2027.'},requirements:verified,application:null},criteria:[{label:'Entry',required:'bachelor',status:'unknown',evidence:{...verified}}],application_step_evidence:[]};
  const session={id:'fictional-repair-session',profile:{name:'Fictional Repair Student'},opportunities:[opportunity],reviewAudit:[],evidence:new Map(),run:{id:'run-repair-1',profileFingerprint:'fixture',pipeline:{checks:{}}},facts:[],documents:[],messages:[],events:[]};
  assert.deepEqual(repairPriority(session),[primaryUrl],'a reviewed, suitable candidate without sourced application details is a repair target');

  const primary={url:primaryUrl,title:'Fictional MSc Application',text:'Fictional MSc Application. Applications are handled through the graduate portal.',links:[{text:'How to apply',url:applyUrl}],retrieved_at:'2026-12-01T00:00:00Z'};
  const applyPage={url:applyUrl,title:'How to apply',text:'How to apply: submit the online application form and upload your transcript in the graduate portal.',links:[],retrieved_at:'2026-12-01T00:01:00Z'};
  session.evidence.set(primaryUrl,primary);
  const previous={...opportunity,funding:null,deadline:null,requirements:null,application:{...verified,quote:'Applications are handled through the graduate portal.'},application_steps:['Apply through the graduate portal'],application_steps_audited:false,integrity_version:0};
  const read=[];const events=[];
  const execute=async(name,args,target)=>{if(name==='read_page'){read.push(args.url);if(args.url===applyUrl)target.evidence.set(applyUrl,applyPage);if(args.url===primaryUrl)target.evidence.set(primaryUrl,primary);return target.evidence.get(args.url);}if(name==='search_web')return {results:[]};throw new Error(`Unexpected tool ${name}`);};
  const generate=async(_agent,_instruction,data)=>{const passage=data.passages.find(item=>item.url===applyUrl);
    return {funding:null,deadline:null,requirements:null,application:passage?{value:'Submit the online application form',evidence_id:passage.id}:null,application_steps:passage?[{value:'Upload your transcript',evidence_id:passage.id}]:[],funding_status:'unknown',deadline_state:'unknown',criteria:[],missing_information:[],reason:'Fixture repair',costs:{},match_components:{}};};
  const review=await deepenReview({...opportunity},previous,session,event=>events.push(event),new AbortController().signal,{execute,generate,topics:['application']});
  assert.ok(read.includes(applyUrl),'the linked application page must be read during field repair');
  assert.equal(review.application?.url,applyUrl,'the application claim cites the linked page');
  assert.match(review.application?.quote||'',/online application form/);
  assert.equal(review.application_steps?.[0]?.url,applyUrl);
});

const promoteId='fictional-early-promote-1';
test('pipeline publishes a verified recommendation before a slower candidate finishes',async()=>{
  const fast={name:'Fictional Fast Programme',university:'Fixture University',country:'Canada',url:'https://example.edu/promote-fast'},
    slow={name:'Fictional Slow Programme',university:'Fixture Institute',country:'Canada',url:'https://example.edu/promote-slow'};
  await seed(promoteId,{profile:{name:'Fictional Promote Student',degree:'B.Tech',target_degree:'M.Sc',countries:'Canada'},opportunities:[],run:{id:'run-promote-1',status:'running',stage:'eligibility',progress:15,queries:['fictional query'],researchBrief:{goal:'M.Sc',destinations:['Canada']},foundCount:2,candidates:[fast,slow],
    pipeline:{version:1,cursor:2,phase:'eligibility',done:{profile:true,discovery:true},started:{},finishedAgents:{},milestones:{},checks:{},repairUsed:false,toolCalls:0,maxToolCalls:100,maxTimeMs:60000,elapsedMs:0,finished:false,active:false}}});
  const session=sessionFor(promoteId),events=[];
  const emit=event=>events.push({event,at:Date.now()});
  let releaseSlow;const slowHeld=new Promise(resolve=>{releaseSlow=resolve;});
  let startedSlow;const slowStarted=new Promise(resolve=>{startedSlow=resolve;});
  let slowResolvedAt=null,promotedAt=null;
  const proof={value:'Fictional evidence',quote:'Fictional evidence sentence.',url:fast.url,status:'Verified'};
  const verified={id:'fixture-promote',name:fast.name,university:fast.university,country:'Canada',url:fast.url,integrity_checked:true,recommended:true,rank:1,eligibility:'conditional',deadline_state:'upcoming',
    claims:{funding:{...proof,value:'Fictional tuition waiver',quote:'Fictional tuition waiver.'},deadline:{...proof,value:'1 May 2027',quote:'Fictional applications close 1 May 2027.'}},
    criteria:[{label:'Entry requirement',required:'bachelor',status:'unknown',evidence:proof}],application_steps:[],application_step_evidence:[]};
  const deps={save:()=>saveSession(session,true),profile:async()=>{},needsInput:async()=>false,discover:async()=>[],progressiveChecks:true,
    check:async candidate=>{
      if(candidate.url===fast.url){session.opportunities=[verified];return {state:'valid'};}
      startedSlow();await slowHeld;slowResolvedAt=Date.now();return {state:'partial',reason:'Slow source held for the promotion gate.'};
    },
    // Mirrors the real dependency: recompute the shortlist and emit it.
    promote:async()=>{
      const recommended=session.opportunities.filter(o=>o.recommended);
      session.run.topFiveIds=recommended.map(o=>o.id);
      if(recommended.length&&!promotedAt)promotedAt=Date.now();
      emit({type:'opportunities',opportunities:session.opportunities});
    },
    rank:async()=>{},draft:async()=>{}};
  const began=Date.now();
  const running=orderedPipeline(session,emit,new AbortController().signal,deps,{});
  await slowStarted;
  assert.ok(promotedAt!==null,'the verified recommendation was published while the slow candidate was still held');
  assert.equal(slowResolvedAt,null,'the slow candidate had not finished when the recommendation appeared');
  assert.deepEqual(session.run.topFiveIds,['fixture-promote'],'the shortlist already holds the verified result');
  const published=events.find(entry=>entry.event.type==='opportunities'&&entry.event.opportunities.some(o=>o.recommended));
  assert.ok(published,'an opportunities event carried the verified recommendation to the student');
  console.log(`MEASURE verified recommendation published ${published.at-began}ms after the verify stage began, before the slow source finished`);
  releaseSlow();await running;
  const receipt=session.run.pipeline.checks[fast.url];
  assert.ok(receipt?.timing&&Number.isFinite(receipt.timing.waitMs),'each candidate receipt records its queue wait for the verification trace');
});
