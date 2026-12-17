// Presentation rules for the discovery experience. These are deterministic and
// shared by the list, the detail pane and the tests, so a student never sees
// "No funding" where the truth is "the page did not say".
import {sourcedRecommendation} from '../server/research-quality.js';

const FACT_LABELS={funding:'Funding',deadline:'Intake or deadline',requirements:'Entry requirements',application:'Application steps'};
const UNCONFIRMED={funding:'Funding unconfirmed',deadline:'Intake unconfirmed',requirements:'Entry requirements unconfirmed',application:'Application steps unconfirmed'};

const hasClaim=(opportunity,key)=>Boolean(opportunity?.claims?.[key]);

export function unconfirmedFacts(opportunity,{completeOnly=false}={}) {
  if(!opportunity)return [];
  if(opportunity.discovery_only)return ['funding','deadline','requirements','application'].map(key=>UNCONFIRMED[key]);
  const gaps=[];
  for(const key of ['funding','deadline','requirements','application']){
    const claim=opportunity.claims?.[key];
    const verified=claim&&!['Partial','Unverified','Missing'].includes(claim.status);
    if(!verified)gaps.push(UNCONFIRMED[key]);
  }
  return completeOnly?gaps.slice(0,1):gaps;
}

// Three labels a student can tell apart at a glance: a lead that was only
// discovered, an opportunity an official page was read for, and a
// recommendation whose funding and current intake are both quoted.
export function opportunityStatus(opportunity,{finished=false}={}) {
  if(!opportunity)return {kind:'none',label:'No result selected',detail:''};
  if(opportunity.discovery_only)return {kind:'lead',label:'Source lead',detail:'Found by search. Official evidence is still incomplete.'};
  if(opportunity.integrity_checked===true){
    if(opportunity.deadline_state==='expired')return {kind:'reviewed',label:'Deadline passed',detail:'The reviewed application deadline has passed.'};
    if(opportunity.eligibility==='not_eligible')return {kind:'reviewed',label:'Eligibility requirement unmet',detail:'A checked requirement rules out this opportunity for the current profile.'};
    if(opportunity.preference_mismatch)return {kind:'reviewed',label:'Outside your preferences',detail:'This opportunity falls outside your current search preferences.'};
    if(sourcedRecommendation(opportunity)){
      return {kind:'verified',label:'Verified recommendation',detail:'Funding and a current intake are both quoted from the official page.'};
    }
    const gap=unconfirmedFacts(opportunity)[0]||'One fact unconfirmed';
    return {kind:'reviewed',label:`Reviewed · ${gap.toLowerCase()}`,detail:'The official page supports this programme, but not every decision fact is confirmed.'};
  }
  if(finished)return {kind:'lead',label:'Not confirmed',detail:'Independent review is incomplete.'};
  if(opportunity.identity_verified)return {kind:'reviewing',label:'Checking evidence',detail:'The official page was found. The independent check is still running.'};
  return {kind:'lead',label:finished?'Source lead':'Checking evidence',detail:'This result still needs an official source check.'};
}

// The backend value is a full sentence. The interface keeps the same truth in
// two pieces: what is known, and whether an official page established it.
export function fundingLine(opportunity) {
  if(!opportunity)return 'Funding unconfirmed';
  if(hasClaim(opportunity,'funding')){
    if(opportunity.integrity_checked!==true)return `Unverified: ${opportunity.funding}`;
    return opportunity.funding||UNCONFIRMED.funding;
  }
  return UNCONFIRMED.funding;
}

export function deadlineLine(opportunity) {
  if(!opportunity)return UNCONFIRMED.deadline;
  if(hasClaim(opportunity,'deadline')){
    if(opportunity.integrity_checked!==true)return `Unverified: ${opportunity.deadline}`;
    return opportunity.deadline||UNCONFIRMED.deadline;
  }
  return UNCONFIRMED.deadline;
}

// The gap a student should see first. A missing amount matters more than a
// research-priority score, so funding leads whenever it is not confirmed.
export function primaryGap(opportunity,{finished=false}={}) {
  if(!opportunity)return null;
  if(opportunity.discovery_only){
    return {key:'source',title:opportunity.attempted?'Source verification incomplete':'Not checked against an official page',body:opportunity.missing_information?.[0]||'Open the source before you rely on any detail.'};
  }
  if(opportunity.integrity_checked!==true){
    return {key:'check',title:finished?'Independent check incomplete':'Independent check still running',body:'Funding, intake and requirements stay unconfirmed until an official page is read and reviewed.'};
  }
  const funding=opportunity.claims?.funding;
  if(!funding||['Partial','Unverified','Missing'].includes(funding.status)){
    return {key:'funding',title:'Funding unconfirmed',body:'The official page supports this programme but does not state funding. Check what is covered before you plan around it. This is not a statement that no funding exists.'};
  }
  const deadline=opportunity.claims?.deadline;
  if(!deadline||['Partial','Unverified','Missing'].includes(deadline.status)){
    return {key:'deadline',title:'Intake unconfirmed',body:'No current intake or closing date is quoted from the official page yet.'};
  }
  const unresolved=(opportunity.criteria||[]).find(criterion=>criterion.status==='unknown');
  if(unresolved){
    return {key:'eligibility',title:`Eligibility question: ${unresolved.label}`,body:unresolved.note||`The source requires ${unresolved.required||'a condition'}. Your profile does not answer it yet.`};
  }
  if(opportunity.eligibility==='conditional'&&opportunity.missing_information?.length){
    return {key:'eligibility',title:'One eligibility detail is open',body:opportunity.missing_information[0]};
  }
  return null;
}

export function nextAction(opportunity,{finished=false}={}) {
  if(!opportunity)return {kind:'search',label:'Start my search',reason:'Share your profile and let the team find real programmes.'};
  if(opportunity.discovery_only){
    return {kind:'source',label:'Open source website',reason:'Check the programme and its current intake on the publisher’s website.'};
  }
  if(opportunity.integrity_checked!==true){
    return {kind:'source',label:'Review source first',reason:'An independent check must finish before a draft can quote this page.'};
  }
  if(opportunity.deadline_state==='expired'||opportunity.eligibility==='not_eligible'||opportunity.preference_mismatch){
    return {kind:'source',label:'Review the official criteria',reason:opportunityStatus(opportunity).detail};
  }
  if(sourcedRecommendation(opportunity)){
    return {kind:'draft',label:'Prepare draft',reason:'Start a draft from the reviewed evidence, then rewrite it in your own words.'};
  }
  if(opportunity.claims?.funding){
    return {kind:'source',label:'Confirm the remaining detail',reason:'Open the official page and confirm the fact that is still unconfirmed before you apply.'};
  }
  return {kind:'source',label:'Check funding on the official site',reason:'Funding is unconfirmed. Ask the provider what the award covers for your intake.'};
}

export function evidencePassages(opportunity) {
  if(!opportunity?.claims)return [];
  return ['funding','deadline','requirements','application'].flatMap(key=>{
    const claim=opportunity.claims[key];
    if(!claim?.quote||!claim?.url)return [];
    return [{key,label:FACT_LABELS[key],value:claim.value,quote:claim.quote,url:claim.url,status:claim.status||'Unverified',retrievedAt:claim.retrieved_at||null}];
  });
}

// Four situations look different on purpose: just started, verifying, finished
// with no qualifying match, and an interruption that keeps saved findings.
export function runPhase(run,{online=true,leads=0,verified=0,checked=0}={}) {
  const status=run?.status;
  // A finished run keeps its own state even when the event stream drops: the
  // saved findings are complete, not interrupted.
  if(run?.pipeline?.finished||status==='completed'||status==='partial'){
    if(verified>0)return {key:'finished',label:'Search finished',detail:`${verified} verified recommendation${verified===1?'':'s'} and ${leads} source lead${leads===1?'':'s'} saved.`};
    return {key:'empty',label:'Search finished · no verified match',detail:'Funding and intake have yet to be verified together for a recommendation.'};
  }
  if(!run)return {key:'idle',label:'No research yet',detail:'Share your profile to start a search.'};
  if(!online||status==='interrupted'||status==='paused'||status==='needs_input'){
    return {key:'interrupted',label:online?'Research needs you':'Connection interrupted',detail:online?'Saved findings stay available. Resume when you are ready.':'Saved findings stay available. Retry the connection.'};
  }
  if(status==='running'){
    return leads>0
      ?{key:'verifying',label:'Leads found · verification underway',detail:`${leads} lead${leads===1?'':'s'} found · ${checked} checked · ${verified} verified. You can read and open a lead now.`}
      :{key:'started',label:'Search just started',detail:'Nova is looking for real programmes. The first lead appears here as soon as it is found.'};
  }
  return {key:'idle',label:'No research yet',detail:'Share your profile to start a search.'};
}

export function countChecked(run) {
  const checks=run?.pipeline?.checks;
  if(checks&&typeof checks==='object')return Object.values(checks).filter(receipt=>receipt?.checked).length;
  return Array.isArray(run?.discovered)?run.discovered.filter(lead=>lead.attempted).length:0;
}
