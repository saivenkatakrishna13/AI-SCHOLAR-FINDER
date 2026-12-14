import {test,expect} from '@playwright/test';
// Discovered source leads must stay visible in Matches even when no
// opportunity has been reviewed yet. This is the client half of the
// "found leads disappear" regression.
const id='leads-fictional-ui-student';
const leads=[
 {url:'https://example.edu/msc-computing',name:'Fictional MSc Computing',university:'Fixture University',country:'Canada',state:'pending',attempted:false,reason:'This source needs an official evidence check before ScholarX can make a recommendation.',officialUrl:null},
 {url:'https://example.edu/msc-data',name:'Fictional MSc Data Science',university:'Fixture Institute',country:'Canada',state:'partial',attempted:true,reason:'The official page needs a follow-up check; research time ended before its details could be established.',officialUrl:null}
];
async function fixture(page,run){
 const state={sessionId:id,profile:{name:'Fictional Leads Student',degree:'B.Tech Computer Science',target_degree:'MSc Computing',countries:'Canada'},messages:[{id:'intro',agent:'nova',content:'I found two source leads to review.',time:Date.now()}],documents:[],opportunities:[],draftDocument:'',facts:[],activity:[],cursor:3,checklist:{},runHistory:[],metrics:{},demoFailures:{},run};
 await page.route('**/api/status',r=>r.fulfill({json:{live:true,provider:'Groq'}}));
 await page.route(`**/api/sessions/${id}`,r=>r.fulfill({json:state}));
 await page.route(`**/api/sessions/${id}/insights`,r=>r.fulfill({json:state}));
 await page.route(`**/api/sessions/${id}/events?*`,r=>r.fulfill({contentType:'text/event-stream',body:': connected\n\n'}));
 await page.goto(`/app?workspace=${id}`);
 return state;
}
const running={id:'run-leads-1',status:'running',stage:'verify',progress:30,foundCount:2,candidates:leads.map(({url,name,university,country})=>({url,name,university,country})),discovered:leads,pipeline:{checks:{[leads[0].url]:{state:'pending'},[leads[1].url]:{state:'partial',reason:'Candidate time limit reached.'}},finished:false}};

test('unreviewed source leads open from Matches while research is running',async({page})=>{
 await fixture(page,running);
 await page.getByRole('button',{name:'Your matches',exact:true}).click();
 await expect(page.locator('.opportunity-card')).toHaveCount(2);
 await expect(page.locator('.rank-badge').first()).toHaveText('SOURCE LEAD');
 await expect(page.locator('.opportunity-card').first().getByRole('link',{name:/Source website/})).toHaveAttribute('href',leads[0].url);
 await expect(page.getByText('A good match starts with your story.')).toHaveCount(0);
 await expect(page.locator('.opportunity-card').first()).toContainText('Missing: official funding evidence');
 await expect(page.locator('.opportunity-card').first()).toContainText('verifying');
});

test('source leads remain visible after a partial finish',async({page})=>{
 await fixture(page,{...running,status:'partial',message:'Partial findings saved. This run has finished.',pipeline:{...running.pipeline,finished:true}});
 await page.getByRole('button',{name:'Your matches',exact:true}).click();
 await expect(page.locator('.opportunity-card')).toHaveCount(2);
 await expect(page.getByText('A good match starts with your story.')).toHaveCount(0);
 await expect(page.locator('.opportunity-card').first().getByText('Funding not confirmed')).toHaveCount(0);
 await expect(page.locator('.opportunity-card').first()).toContainText('Missing: official funding evidence');
});
