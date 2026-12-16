import test from 'node:test';
import assert from 'node:assert/strict';
import {opportunityStatus,fundingLine,deadlineLine,primaryGap,nextAction,evidencePassages,runPhase,countChecked} from '../shared/opportunity-view.js';

const proof={value:'Tuition is covered',quote:'The award covers tuition for the full programme.',url:'https://example.edu/award',status:'Verified',retrieved_at:'2026-12-01T00:00:00Z'};
test('closed and unsuitable saved results cannot be presented as verified recommendations or draft actions',()=>{
  for(const exclusion of [{deadline_state:'expired'},{eligibility:'not_eligible'},{preference_mismatch:true}]){
    const item={...verified,...exclusion};
    assert.equal(opportunityStatus(item).kind,'reviewed');
    assert.equal(nextAction(item).kind,'source');
  }
});
const verified={id:'v1',name:'Fictional MSc Computing',university:'Fixture University',country:'Canada',url:'https://example.edu/msc',integrity_checked:true,identity_verified:true,recommended:true,rank:1,eligibility:'conditional',deadline_state:'upcoming',funding:'Tuition is covered',deadline:'1 May 2027',
  claims:{funding:{...proof,value:'Tuition is covered'},deadline:{...proof,value:'1 May 2027',quote:'Applications close 1 May 2027.'},requirements:{...proof,value:'A bachelor degree',quote:'Applicants need a bachelor degree.'},application:{...proof,value:'Apply online',quote:'Apply through the graduate portal.'}},criteria:[]};
const noFunding={...verified,id:'nf1',funding:'Funding not confirmed from official sources',claims:{funding:null,deadline:{...proof,value:'1 May 2027',quote:'Applications close 1 May 2027.'},requirements:verified.claims.requirements,application:verified.claims.application}};
const lead={id:'lead:1',name:'Fixture Programme details pending',university:'Fixture University',country:'Canada',url:'https://example.edu/lead',discovery_only:true,integrity_checked:false,identity_verified:false,recommended:false,funding:'Funding unconfirmed',deadline:'Intake unconfirmed',claims:{},criteria:[],missing_information:['This source needs an official evidence check before ScholarX can make a recommendation.']};

test('a verified recommendation is labelled differently from a reviewed lead',()=>{
  assert.equal(opportunityStatus(verified).label,'Verified recommendation');
  assert.equal(opportunityStatus(lead).label,'Source lead');
  assert.equal(opportunityStatus({...verified,identity_verified:false,integrity_checked:false}).label,'Checking evidence');
  assert.match(opportunityStatus(noFunding).label,/Reviewed · funding unconfirmed/);
});

test('missing funding reads as unconfirmed, never as no funding',()=>{
  assert.equal(fundingLine(noFunding),'Funding unconfirmed');
  assert.equal(fundingLine(lead),'Funding unconfirmed');
  assert.equal(fundingLine({...verified,claims:{}}),'Funding unconfirmed');
  assert.equal(fundingLine(verified),'Tuition is covered');
  assert.equal(deadlineLine({...verified,claims:{funding:proof}}),'Intake unconfirmed');
  for(const value of [fundingLine(noFunding),fundingLine(lead),deadlineLine(lead),primaryGap(noFunding)?.title])
    assert.doesNotMatch(String(value),/no funding|not funded|unfunded/i);
});

test('the first gap a student sees is the one that changes their decision',()=>{
  assert.equal(primaryGap(noFunding).key,'funding');
  assert.equal(primaryGap(noFunding).title,'Funding unconfirmed');
  assert.match(primaryGap(lead).title,/Not checked/);
  assert.match(primaryGap({...noFunding,integrity_checked:false}).title,/Independent check/);
  assert.equal(primaryGap({...verified,eligibility:'appears_eligible',claims:{...verified.claims,funding:null}}).key,'funding');
  assert.equal(primaryGap(verified),null);
});

test('each result offers one next action a student can take now',()=>{
  assert.equal(nextAction(verified).label,'Prepare draft');
  assert.equal(nextAction(noFunding).label,'Check funding on the official site');
  assert.equal(nextAction(lead).kind,'source');
  assert.equal(nextAction(lead).label,'Open the official page');
  assert.equal(nextAction({...verified,integrity_checked:false}).label,'Review source first');
  for(const action of [nextAction(verified),nextAction(noFunding),nextAction(lead),nextAction(null)])
    assert.ok(action.reason&&action.label,'every action explains itself');
});

test('source passages stay attached to the field and page they came from',()=>{
  const passages=evidencePassages(verified);
  assert.deepEqual(passages.map(p=>p.key),['funding','deadline','requirements','application']);
  assert.ok(passages.every(p=>p.url&&p.quote&&p.label));
  assert.equal(evidencePassages(lead).length,0,'a discovery lead has no passages to show');
  assert.equal(evidencePassages(noFunding).length,3,'only established fields are listed');
});

test('the four run situations are visibly different and their counts come from the run',()=>{
  const run={status:'running',stage:'verify',pipeline:{checks:{a:{checked:true},b:{checked:false}}}};
  assert.equal(runPhase(run,{leads:0}).key,'started');
  const verifying=runPhase(run,{leads:2,checked:1,verified:0});
  assert.equal(verifying.key,'verifying');
  assert.match(verifying.detail,/2 leads found · 1 checked/);
  assert.equal(runPhase({status:'partial',pipeline:{finished:true}},{leads:2,verified:0}).key,'empty');
  const finished=runPhase({status:'completed',pipeline:{finished:true}},{leads:1,verified:1});
  assert.equal(finished.key,'finished');
  assert.match(finished.detail,/1 verified recommendation and 1 source lead/);
  assert.equal(runPhase(run,{online:false,leads:2}).key,'interrupted');
  assert.equal(runPhase({status:'paused'}).key,'interrupted');
  assert.equal(countChecked(run),1);
  assert.equal(countChecked({discovered:[{attempted:true},{attempted:false}]}),1);
  assert.equal(countChecked(null),0);
});
