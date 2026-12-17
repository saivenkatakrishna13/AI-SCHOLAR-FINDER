import {test,expect} from '@playwright/test';
const id='discovery-fictional-student-2026';
const at='2026-12-01T00:00:00.000Z';
const verified={
 id:'discovery-verified',name:'Fictional MSc Computational Science',university:'Fixture University',country:'Canada',url:'https://example.edu/msc-computing',recommended:true,rank:1,integrity_checked:true,identity_verified:true,eligibility:'conditional',deadline_state:'upcoming',score:61,
 reason:'Your computing degree and stated interest in machine learning match this programme.',
 funding:'Full tuition waiver',deadline:'15 January 2027',
 claims:{
  funding:{value:'Full tuition waiver',quote:'The programme offers a full tuition waiver to admitted students.',url:'https://example.edu/msc-computing/funding',status:'Verified',retrieved_at:at},
  deadline:{value:'15 January 2027',quote:'Applications for the September 2027 intake close 15 January 2027.',url:'https://example.edu/msc-computing',status:'Verified',retrieved_at:at},
  requirements:{value:'A bachelor degree in computing',quote:'Applicants need a bachelor degree in a computing subject.',url:'https://example.edu/msc-computing',status:'Verified',retrieved_at:at},
  application:{value:'Apply through the graduate portal',quote:'Submit your application through the graduate portal.',url:'https://example.edu/msc-computing',status:'Verified',retrieved_at:at}},
 criteria:[{label:'English language score',required:'IELTS 6.5',student_value:'Not supplied',status:'unknown',evidence:{value:'IELTS 6.5',quote:'Applicants need IELTS 6.5 overall.',url:'https://example.edu/msc-computing',status:'Verified',retrieved_at:at}}],
 application_steps:['Apply through the graduate portal'],application_step_evidence:[{value:'Apply through the graduate portal',quote:'Submit your application through the graduate portal.',url:'https://example.edu/msc-computing',status:'Verified',retrieved_at:at}]};
const reviewed={
 ...verified,id:'discovery-reviewed',name:'Fictional MSc Data Science',university:'Fixture Institute',url:'https://example.edu/msc-data',rank:2,recommended:false,score:48,
 reason:'The programme page describes a data science master that matches your stated goal.',
 funding:'Funding not confirmed from official sources',
 claims:{funding:null,deadline:verified.claims.deadline,requirements:verified.claims.requirements,application:verified.claims.application},
 criteria:[]};
const leadNames=['Fictional Programme One','Fictional Programme Two','Fictional Programme Three','Fictional Programme Four','Fictional Programme Five','Fictional Programme Six','Fictional Programme Seven','Fictional Programme Eight'];
const leads=leadNames.map((name,index)=>({name,university:`Fixture Institute ${index+1}`,country:index%2?'Canada':'Germany',url:`https://example.edu/lead-${index+1}`,reason:'Found in a search result.',state:'partial',attempted:true}));
const checks=Object.fromEntries(leads.map((lead,index)=>[lead.url,{state:'partial',checked:index<2,reason:'Candidate time limit reached.'}]));
const running={id:'run-discovery',status:'running',stage:'verify',progress:38,foundCount:10,candidates:leads,discovered:leads,pipeline:{finished:false,checks},researchBrief:{goal:'MSc Computer Science',destinations:['Canada']}};

function state(overrides={}){
 return {sessionId:id,profile:{name:'Fictional Discovery Student',degree:'B.Tech Computer Science',target_degree:'MSc Computer Science',countries:'Canada'},messages:[{id:'intro',agent:'nova',content:'I found source leads. Sage is checking them.',time:Date.now()}],documents:[],opportunities:[verified,reviewed],draftDocument:'',facts:[],activity:[],cursor:3,checklist:{},runHistory:[],metrics:{},demoFailures:{},run:running,...overrides};
}
async function enter(page,overrides={},options={}){
 const data=state(overrides);
 await page.route('**/api/status',route=>route.fulfill({json:{live:true,provider:'Groq'}}));
 await page.route(`**/api/sessions/${id}`,route=>route.fulfill({json:data}));
 await page.route(`**/api/sessions/${id}/insights`,route=>route.fulfill({json:data}));
 // A closed stub stream makes EventSource report an error. Keep the request
 // pending so the fixture represents a healthy live connection.
 if(options.interrupt)await page.route(`**/api/sessions/${id}/events?*`,route=>route.abort());
 else await page.route(`**/api/sessions/${id}/events?*`,()=>new Promise(()=>{}));
 await page.goto(`/app?workspace=${id}`);
 await page.getByRole('button',{name:'Your matches',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Your next possibilities',exact:true})).toBeVisible();
 return data;
}

test('leads, reviewed pages and verified recommendations carry distinct labels',async({page})=>{
 await enter(page);
 await expect(page.locator('.opportunity-card .mx-decision.verified')).toContainText('Verified recommendation');
 await expect(page.locator('.opportunity-card .mx-decision.reviewed')).toContainText('Reviewed · funding unconfirmed');
 await expect(page.locator('.opportunity-card .mx-decision.lead').first()).toContainText('Source lead');
 await expect(page.locator('.mx-detail .mx-decision.verified')).toContainText('Verified recommendation');
 await expect(page.locator('.opportunity-card[data-kind=reviewed]')).toContainText('Funding unconfirmed');
 await expect(page.getByText('No funding',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Recommendations 1',exact:true}).click();
 await expect(page.locator('.opportunity-card')).toHaveCount(1);
 await expect(page.locator('.opportunity-card .mx-decision.verified')).toBeVisible();
});

test('an opened result explains the biggest gap, the evidence and the next step',async({page})=>{
 await enter(page);
 const gap=page.locator('.mx-gap');
 await expect(gap).toContainText('Eligibility question: English language score');
 const evidence=page.locator('.mx-evidence');
 await expect(evidence).toContainText('The programme offers a full tuition waiver to admitted students.');
 await expect(evidence.locator('.mx-passage').first().locator('.mx-passage-meta a')).toHaveAttribute('href','https://example.edu/msc-computing/funding');
 await expect(page.locator('.mx-next')).toContainText('Prepare draft');
 const gapBox=await gap.boundingBox(),evidenceBox=await evidence.boundingBox(),factsBox=await page.locator('.mx-facts').boundingBox();
 expect(gapBox.y).toBeLessThan(evidenceBox.y);
 expect(gapBox.y).toBeLessThan(factsBox.y);
 await page.locator('.mx-row-open',{hasText:'Fictional MSc Data Science'}).click();
 await expect(page.locator('.mx-gap')).toContainText('Funding unconfirmed');
 await expect(page.locator('.mx-gap')).toContainText('not a statement that no funding exists');
 await expect(page.locator('.mx-next')).toContainText('Check funding on the official site');
});

test('filters and list position survive opening and closing a result on a phone',async({page})=>{
 await enter(page);
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:/^All found/}).click();
 await page.getByRole('textbox',{name:'Search opportunities'}).fill('Fictional');
 await page.locator('.mx-list').evaluate(element=>{element.scrollTop=260;});
 const before=await page.locator('.mx-list').evaluate(element=>element.scrollTop);
 await page.locator('.mx-row-open',{hasText:'Fictional Programme Four'}).click();
 await expect(page.locator('.mx-detail')).toBeVisible();
 await expect(page.locator('.mx-back')).toBeVisible();
 await expect(page.locator('.mx-list')).toBeHidden();
 await page.locator('.mx-back').click();
 await expect(page.locator('.mx-list')).toBeVisible();
 await expect(page.getByRole('textbox',{name:'Search opportunities'})).toHaveValue('Fictional');
 await expect(page.locator('.mx-list')).toHaveCount(1);
 expect(await page.locator('.mx-list').evaluate(element=>element.scrollTop)).toBe(before);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('a started search, a verifying search and an empty finish look different and each names a next action',async({page})=>{
 await enter(page,{opportunities:[],run:{...running,foundCount:0,candidates:[],discovered:[],pipeline:{finished:false,checks:{}}}});
 await expect(page.locator('.mx-phase')).toContainText('Search just started');
 await expect(page.locator('.empty-state')).toContainText('Your search is running.');
 await page.unroute(`**/api/sessions/${id}`);
 await page.unroute(`**/api/sessions/${id}/insights`);
 await enter(page);
 await expect(page.locator('.mx-phase')).toContainText('Leads found · verification underway');
 await expect(page.locator('.mx-phase')).toContainText('2 checked');
 await page.unroute(`**/api/sessions/${id}`);
 await page.unroute(`**/api/sessions/${id}/insights`);
 await enter(page,{opportunities:[],run:{...running,status:'partial',pipeline:{finished:true,checks}}});
 await expect(page.locator('.mx-phase')).toContainText('Search finished · no verified match');
 await expect(page.getByRole('button',{name:'Broaden my preferences',exact:true})).toBeVisible();
});

test('an interrupted connection keeps verified results visible and offers a retry',async({page})=>{
 await enter(page,{}, {interrupt:true});
 await expect(page.locator('.mx-phase.interrupted')).toContainText('Connection interrupted');
 await expect(page.locator('.mx-phase.interrupted')).toContainText('Retry the connection');
 await expect(page.locator('.mx-phase.interrupted')).toContainText('Saved findings stay available');
 await expect(page.locator('.opportunity-card').first()).toContainText('Fictional MSc Computational Science');
});
