// Captures the finished experience with fictional data. The browser talks to
// Vite only; every API call is answered by a fixture below.
import {chromium} from '@playwright/test';

const web='http://127.0.0.1:5173';
const id='capture-fictional-student-2026';
const at='2026-12-01T00:00:00.000Z';
const claim=(value,quote,url,status='Verified')=>({value,quote,url,status,retrieved_at:at});
const verified={id:'capture-verified',name:'Fictional MSc Computational Science',university:'Fixture University',country:'Canada',url:'https://example.edu/msc-computing',recommended:true,rank:1,integrity_checked:true,identity_verified:true,eligibility:'conditional',deadline_state:'upcoming',score:61,
 reason:'Your computing degree and your stated interest in machine learning match this programme, and the intake starts after your graduation.',
 funding:'Full tuition waiver',deadline:'15 January 2027',
 claims:{funding:claim('Full tuition waiver','The programme offers a full tuition waiver to admitted students.','https://example.edu/msc-computing/funding'),deadline:claim('15 January 2027','Applications for the September 2027 intake close 15 January 2027.','https://example.edu/msc-computing'),requirements:claim('A bachelor degree in computing','Applicants need a bachelor degree in a computing subject.','https://example.edu/msc-computing'),application:claim('Apply through the graduate portal','Submit your application through the graduate portal.','https://example.edu/msc-computing')},
 criteria:[{label:'English language score',required:'IELTS 6.5 overall',student_value:'Not supplied',status:'unknown',evidence:claim('IELTS 6.5','Applicants need IELTS 6.5 overall.','https://example.edu/msc-computing')}],
 application_steps:['Apply through the graduate portal'],application_step_evidence:[claim('Apply through the graduate portal','Submit your application through the graduate portal.','https://example.edu/msc-computing')]};
const reviewed={...verified,id:'capture-reviewed',name:'Fictional MSc Data Science',university:'Fixture Institute',url:'https://example.edu/msc-data',rank:2,recommended:false,score:48,reason:'The programme page describes a data science master that matches your stated goal.',funding:'Funding not confirmed from official sources',claims:{funding:null,deadline:verified.claims.deadline,requirements:verified.claims.requirements,application:verified.claims.application},criteria:[]};
const leads=['Fictional MSc Software Engineering','Fictional MSc Information Systems','Fictional MEng Data Engineering','Fictional MSc Applied Computing','Fictional MSc Artificial Intelligence'].map((name,index)=>({name,university:`Fixture Institute ${index+1}`,country:'Canada',url:`https://example.edu/lead-${index+1}`,reason:'Found in a search result.',state:'partial',attempted:true}));
const checks=Object.fromEntries(leads.map((lead,index)=>[lead.url,{state:'partial',checked:index<2,reason:'Candidate time limit reached.'}]));
const running={id:'run-capture',status:'running',stage:'verify',progress:38,foundCount:8,candidates:leads,discovered:leads,pipeline:{finished:false,checks},researchBrief:{goal:'MSc Computer Science',destinations:['Canada']}};
const baseState={sessionId:id,profile:{name:'Fictional Student',degree:'B.Tech Computer Science',target_degree:'MSc Computer Science',countries:'Canada'},messages:[{id:'intro',agent:'nova',content:'I found source leads. Sage is checking them.',time:Date.now()}],documents:[],opportunities:[verified,reviewed],draftDocument:'',facts:[],activity:[],cursor:3,checklist:{},runHistory:[],metrics:{},demoFailures:{},run:running};

async function stub(page,state){
 await page.route('**/api/status',route=>route.fulfill({json:{live:true,provider:'Groq',agents:{mira:true,arjun:true,nova:true,sage:true,leo:true},models:{mira:'openai/gpt-oss-120b',arjun:'openai/gpt-oss-120b',nova:'openai/gpt-oss-20b',sage:'openai/gpt-oss-120b',leo:'openai/gpt-oss-120b'},scrapling:true,storage:'local-disk'}}));
 await page.route(`**/api/sessions/${id}`,route=>route.fulfill({json:state}));
 await page.route(`**/api/sessions/${id}/insights`,route=>route.fulfill({json:state}));
 await page.route(`**/api/sessions/${id}/events?*`,()=>new Promise(()=>{}));
}

const browser=await chromium.launch();
const results={screenshots:[],checks:{},errors:[]};
const watch=page=>page.on('pageerror',error=>results.errors.push(error.message));
const openMatches=async(page,state)=>{
 await watch(page);await stub(page,state);
 await page.goto(`${web}/app?workspace=${id}`);
 await page.locator('.app-shell').waitFor({timeout:15000});
 const width=await page.evaluate(()=>innerWidth);
 if(width<700){
  await page.getByRole('button',{name:'Open chat list'}).click();
  await page.locator('.sidebar-tabs').getByRole('button',{name:/^Matches/}).click();
 }else{
  await page.getByRole('button',{name:'Your matches',exact:true}).click();
 }
 await page.locator('.matches-view').waitFor({timeout:15000});
 await page.waitForTimeout(400);
};
async function shot(page,name){await page.screenshot({path:`artifacts/${name}.png`});results.screenshots.push(`artifacts/${name}.png`);}

// Hero, light then dark, desktop.
let context=await browser.newContext({viewport:{width:1440,height:900}});let page=await context.newPage();
await page.goto(web+'/');
await page.waitForTimeout(2600);
await shot(page,'ui-hero-light');
await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
await page.waitForTimeout(1400);
await shot(page,'ui-hero-dark');
results.checks.heroHeadline=await page.getByRole('heading',{name:'Find scholarships that fit your plans.'}).isVisible();
results.checks.startAction=await page.getByRole('link',{name:'Start my search',exact:true}).isVisible();
await context.close();

// WebGL fallback and phone hero.
context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();
await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(String(type).includes('webgl'))return null;return original.call(this,type,...args);};});
await page.goto(web+'/');
await page.waitForTimeout(700);
results.checks.fallbackScene=await page.locator('.scholar-landing').getAttribute('data-scene');
results.checks.fallbackCards=await page.locator('.stack-card').count();
results.checks.phoneOverflow=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
await shot(page,'ui-hero-phone-fallback');
await context.close();

// Matches, desktop light and dark.
context=await browser.newContext({viewport:{width:1440,height:900}});page=await context.newPage();
await openMatches(page,baseState);
results.checks.detailHeading=await page.locator('.mx-detail h2').innerText();
results.checks.gap=await page.locator('.mx-gap strong').innerText();
results.checks.verifiedLabel=await page.locator('.mx-detail .mx-decision').innerText();
await shot(page,'ui-matches-desktop-light');
await page.getByRole('button',{name:'Switch to dark mode',exact:true}).click();
await page.waitForTimeout(400);
await shot(page,'ui-matches-desktop-dark');
// Keyboard: reach a result row without a mouse and keep the focus ring visible.
await page.getByRole('button',{name:'Switch to light mode',exact:true}).click();
await page.locator('.mx-row-open').first().focus();
results.checks.keyboardFocus=await page.evaluate(()=>document.activeElement?.className||'');
await page.keyboard.press('Tab');
results.checks.keyboardNext=await page.evaluate(()=>document.activeElement?.textContent?.slice(0,40)||'');
await shot(page,'ui-matches-keyboard-focus');
await context.close();

// A lead awaiting verification, desktop.
const pending={...baseState,opportunities:[],run:{...running,foundCount:3,candidates:leads.slice(0,3),discovered:leads.slice(0,3),pipeline:{finished:false,checks:{[leads[0].url]:{state:'pending',checked:false},[leads[1].url]:{state:'pending',checked:false}}}}};
context=await browser.newContext({viewport:{width:1440,height:900}});page=await context.newPage();
await openMatches(page,pending);
results.checks.pendingPhase=await page.locator('.mx-phase strong').innerText();
await shot(page,'ui-lead-pending');
await context.close();

// Expanded result on a phone.
context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();
await openMatches(page,baseState);
await page.locator('.mx-row-open',{hasText:'Fictional MSc Data Science'}).click();
await page.waitForTimeout(400);
await shot(page,'ui-matches-phone-detail');
await page.locator('.mx-back').click();
await page.locator('.mx-row-open').first().click();
await page.locator('.mx-evidence').scrollIntoViewIfNeeded();
await shot(page,'ui-matches-phone-evidence');
results.checks.phoneOverflowDetail=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
await context.close();

// Reduced motion keeps the phone landing readable and still.
context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});page=await context.newPage();
await page.goto(web+'/');
await page.waitForTimeout(500);
results.checks.reducedMotionScene=await page.locator('.scholar-landing').getAttribute('data-scene');
results.checks.reducedMotionFrames=await page.locator('.landing-canvas').getAttribute('data-frames');
await page.waitForTimeout(400);
results.checks.reducedMotionFramesLater=await page.locator('.landing-canvas').getAttribute('data-frames');
await shot(page,'ui-hero-reduced-motion');
await context.close();
await browser.close();

console.log(JSON.stringify(results,null,2));
