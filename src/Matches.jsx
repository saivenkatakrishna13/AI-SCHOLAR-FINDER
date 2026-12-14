import React,{useEffect,useMemo,useRef,useState} from 'react';
import {discoveryResults,shortlistLeads} from '../shared/discovery-results';
import {gradeComparison} from '../server/grade-comparison';
import {evidenceCoverage,sourcedRecommendation} from '../server/research-quality';
import MatchDetails,{SourceBadge} from './MatchDetails';
import {deadlineInfo} from '../shared/match-planning';
import {ArrowUpRight,ExternalLink,FileText,Download,Search,Check,Minus,HelpCircle,ChevronDown,GitCompareArrows,Compass,ArrowRight,ShieldCheck,ArrowLeft,Clock3,Loader2,CircleAlert,RefreshCw,Play} from 'lucide-react';
import {StatusPill} from './ui';
import {apiUrl} from './api';
import {fundingLine,deadlineLine,opportunityStatus,primaryGap,nextAction,evidencePassages,runPhase,countChecked} from '../shared/opportunity-view';
import './matches.css';

const flags={Canada:'🇨🇦',Germany:'🇩🇪',Singapore:'🇸🇬',Netherlands:'🇳🇱','United Kingdom':'🇬🇧',UK:'🇬🇧',Australia:'🇦🇺',USA:'🇺🇸','United States':'🇺🇸',France:'🇫🇷',Sweden:'🇸🇪'};
const host=url=>{try{return new URL(url).hostname.replace(/^www\./,'');}catch{return 'source';}};
const sourceLinks=o=>[...new Map([...Object.values(o.claims||{}).filter(c=>c?.url&&c?.quote),...(o.sources||[])].map(s=>[s.url,s.url])).values()].slice(0,4);
const rankText=(o,i,finished)=>o.discovery_only?'SOURCE LEAD':o.integrity_checked!==true?o.identity_verified?'PARTIAL':finished?'UNVERIFIED':'CHECKING':sourcedRecommendation(o)?'TOP '+o.rank:(o.rank||99)<=5?'NEEDS SOURCES':'RESEARCHED '+(o.rank||i+1);
const typeLabel=o=>o.type==='scholarship'?'Scholarship':'University program';

function DecisionLabel({opportunity,finished}){
 const status=opportunityStatus(opportunity,{finished});
 return <span className={`mx-decision ${status.kind}`} title={status.detail}>{status.label}</span>;
}

function RunBanner({run,online,leads,verified,checked,onResume,onFinish,onProfile,onStart,busy,canFinish}){
 const phase=runPhase(run,{online,leads,verified,checked});
 if(phase.key==='idle')return null;
 const actions=phase.key==='interrupted'
  ?<><button className="secondary-button" onClick={onResume} disabled={busy}><Play size={15}/>Resume research</button>{canFinish&&<button className="secondary-button" onClick={onFinish} disabled={busy}>Save current findings</button>}</>
  :phase.key==='empty'
   ?<><button className="secondary-button" onClick={onProfile}>Broaden my preferences</button><button className="secondary-button" onClick={onStart} disabled={busy}>Start a new search</button></>
   :phase.key==='verifying'||phase.key==='started'
    ?<>{canFinish&&<button className="secondary-button" onClick={onFinish} disabled={busy}>Save current findings</button>}</>
    :<button className="secondary-button" onClick={onStart} disabled={busy}><Compass size={15}/>Start a new search</button>;
 return <section className={`mx-phase ${phase.key}`} role="status" aria-live="polite">
  <span className="mx-phase-icon">{phase.key==='interrupted'?<CircleAlert size={19}/>:phase.key==='empty'?<Search size={19}/>:phase.key==='finished'?<Check size={19}/>:<Loader2 size={19} className="spin"/>}</span>
  <div className="mx-phase-copy"><strong>{phase.label}</strong><p>{phase.detail}</p>
   {(phase.key==='verifying'||phase.key==='started')&&<div className="mx-phase-meter" aria-hidden="true"><span style={{width:`${Math.max(6,Math.min(96,run?.progress||8))}%`}}/></div>}
  </div>
  <div className="mx-phase-actions">{actions}</div>
 </section>;
}

function OpportunityRow({opportunity:o,i,selected,finished,compare,onToggleCompare,onOpen,onDraft,busy,profile}){
 const status=opportunityStatus(o,{finished});
 const linked=sourceLinks(o);
 return <article className={`opportunity-card ${selected?'is-selected':''}`} data-kind={status.kind} aria-current={selected?'true':undefined}>
  <div className="opportunity-top"><span className={`rank-badge ${status.kind}`}>{rankText(o,i,finished)}</span><label className="compare-check"><input type="checkbox" checked={compare.includes(o.id)} disabled={!compare.includes(o.id)&&compare.length>=3} onChange={()=>onToggleCompare(o.id)}/>Compare</label></div>
  <div className="institution-line"><span>{flags[o.country]||'🌐'}</span><span className="mx-institution">{o.university||'University / funder missing'}</span><span className="institution-country">{o.country||'Country missing'}</span></div>
  <div className="mx-row-title"><button type="button" className="mx-row-open" onClick={()=>onOpen(o.id)} aria-expanded={selected}><span>{o.name}</span><ChevronDown size={16}/></button></div>
  <div className="opportunity-labels">
   <DecisionLabel opportunity={o} finished={finished}/>
   <StatusPill status={o.integrity_checked!==true?(finished?'unknown':'verifying'):o.preference_mismatch?'outside_preferences':o.eligibility}/>
   <span className="type-pill">{typeLabel(o)}</span>
  </div>
  <p className="match-reason">{o.discovery_only?`${o.reason}${o.missing_information?.[0]?' '+o.missing_information[0]:''}`:o.integrity_checked===true?o.reason:'This is a partial lead. Its funding, intake, requirements and application details have not all passed independent verification. The source excerpts below remain unverified; no admission or funding eligibility is established.'}</p>
  {o.exclusion_reason&&<p className="funding-caveat">{o.exclusion_reason}</p>}
  <div className="opportunity-key-facts">
   <div><span>FUNDING</span><strong>{fundingLine(o)}</strong></div>
   <div><span>DEADLINE / INTAKE</span><strong>{deadlineLine(o)}</strong></div>
  </div>
  {o.funding_caveat&&<p className="funding-caveat">{o.funding_caveat}</p>}
  <div className="card-sources"><ShieldCheck size={13}/><span>{linked.length?`${linked.length} source${linked.length===1?'':'s'} for this card:`:'No official source excerpt yet.'}</span>{linked.map(url=><a key={url} href={url} target="_blank" rel="noreferrer" title={url}>{host(url)}<ExternalLink size={10}/></a>)}</div>
  <a className="official-match-source" href={o.url} target="_blank" rel="noreferrer">{o.integrity_checked?'Official source':'Source awaiting ownership verification'}: {o.url}<ExternalLink size={11}/></a>
  <div className="card-actions">
   <a href={o.url} target="_blank" rel="noreferrer">{o.integrity_checked!==true?'Source website':'Official website'}<ArrowUpRight size={13}/></a>
   <button type="button" className="mx-open-button" onClick={()=>onOpen(o.id)}>Why it fits and evidence<ArrowRight size={15}/></button>
   <button className="primary-button" title={o.integrity_checked!==true?'Sage must review this source before Leo can draft from it.':undefined} disabled={busy||!o.id||o.integrity_checked!==true} onClick={()=>onDraft(o)}><FileText size={16}/>{o.integrity_checked!==true?'Review source first':'Prepare draft'}</button>
  </div>
 </article>;
}

function OpportunityDetail({opportunity:o,checklist,onTask,onResolve,onDraft,busy,profile,onBack,flash,paneRef}){
 const status=opportunityStatus(o,{finished:false}),gap=primaryGap(o),action=nextAction(o),passages=evidencePassages(o),deadline=deadlineInfo(o);
 return <aside className="mx-detail" aria-label="Opportunity details" ref={paneRef}>
  <div className="mx-detail-bar"><button type="button" className="mx-back" onClick={onBack}><ArrowLeft size={17}/>Back to results</button><span>{typeLabel(o)}</span></div>
  <header className="mx-detail-head">
   <div className="mx-detail-labels"><DecisionLabel opportunity={o}/><StatusPill status={o.integrity_checked!==true?'verifying':o.eligibility}/></div>
   <h2>{o.name}</h2>
   <p className="mx-detail-inst">{flags[o.country]||'🌐'} {o.university||'University / funder missing'}{o.country?` · ${o.country}`:''}</p>
  </header>
  {gap&&<section className={`mx-gap ${gap.key}`}><CircleAlert size={18}/><div><strong>{gap.title}</strong><p>{gap.body}</p></div></section>}
  <section className="mx-next"><span>NEXT STEP</span><p>{action.reason}</p>
   {action.kind==='draft'?<button className="primary-button" disabled={busy} onClick={()=>onDraft(o)}><FileText size={16}/>{action.label}</button>
    :action.kind==='answer'?<button className="secondary-button" onClick={onResolve}><HelpCircle size={16}/>{action.label}</button>
    :<a className="secondary-button" href={o.url} target="_blank" rel="noreferrer">{action.label}<ArrowUpRight size={15}/></a>}
  </section>
  <section className="mx-facts" aria-label="Key facts">
   <div className={flash.includes('funding')?'is-updated':''}><span>FUNDING</span><strong>{fundingLine(o)}</strong></div>
   <div className={flash.includes('deadline')?'is-updated':''}><span>INTAKE / DEADLINE</span><strong>{deadlineLine(o)}</strong>{deadline.status&&<small>{deadline.status==='Missing'||deadline.status==='Intake stated'?deadline.timezone||'Official wording only':`${deadline.status}${deadline.days!==null?` · ${deadline.days} days`:''}; UTC estimate. Confirm the provider’s closing time.`}</small>}</div>
   <div className={flash.includes('reason')?'is-updated':''}><span>WHY IT FITS</span><p className="mx-detail-reason">{o.discovery_only?o.reason:o.integrity_checked===true?o.reason:'The official page has not confirmed this lead. The text below is a summary of what was discovered, not evidence.'}</p>{o.exclusion_reason&&<p className="funding-caveat">{o.exclusion_reason}</p>}{o.funding_caveat&&<p className="funding-caveat">{o.funding_caveat}</p>}</div>
  </section>
  <section className="mx-evidence" aria-label="Evidence from the official source">
   <div className="mx-evidence-head"><h3>Evidence from the official source</h3><a href={o.url} target="_blank" rel="noreferrer">{host(o.url)}<ExternalLink size={12}/></a></div>
   {passages.length?passages.map(passage=><figure className="mx-passage" key={passage.key}>
     <figcaption><span>{passage.label}</span><SourceBadge claim={o.claims[passage.key]} reviewed={o.integrity_checked===true}/></figcaption>
     <blockquote>{passage.quote}</blockquote>
     <p className="mx-passage-meta"><a href={passage.url} target="_blank" rel="noreferrer">{host(passage.url)}<ExternalLink size={11}/></a>{passage.retrievedAt?` · read ${new Date(passage.retrievedAt).toLocaleDateString()}`:''}</p>
   </figure>):<p className="mx-empty-evidence">{o.discovery_only?'No official passage has been read for this lead yet. Open the source to check it yourself.':'No source passage is saved for this opportunity yet.'}</p>}
  </section>
  <details className="match-details"><summary>Eligibility & missing information <ChevronDown size={17}/></summary><div className="criteria-list">{(o.criteria||[]).map((raw,j)=>{const c={...raw,...(gradeComparison(raw,{original_grade:profile.cgpa,cgpa_scale:profile.cgpa_scale})||{})};return <div key={j}><span className={`criterion-icon ${c.status}`}>{c.status==='met'?<Check size={14}/>:c.status==='not_met'?<Minus size={14}/>:<HelpCircle size={14}/>}</span><div><strong>{c.label}</strong><p>{c.required}</p>{c.note&&<p>{c.note}</p>}<small>Your profile: {c.student_value}</small></div><StatusPill status={c.conversion_check?'needs_conversion_check':c.status}/></div>;})}</div>{!o.criteria?.length&&<p className="mx-empty-evidence">No eligibility criteria are quoted yet. Treat eligibility as unknown.</p>}{o.missing_information?.length>0&&<div className="missing-box"><strong>What still needs checking</strong><ul>{o.missing_information.map((item,index)=><li key={index}>{item}</li>)}</ul></div>}</details>
  <details className="match-details"><summary>How to apply <ChevronDown size={17}/></summary><ol className="application-steps">{(o.application_steps||[]).map((step,index)=><li key={index}>{step}{o.application_step_evidence?.[index]&&<> <a href={o.application_step_evidence[index].url} target="_blank" rel="noreferrer">Source <ExternalLink size={12}/></a><blockquote>{o.application_step_evidence[index].quote}</blockquote></>}</li>)}</ol></details>
  <details className="match-details"><summary>Source evidence & research priority <ChevronDown size={17}/></summary><div className="evidence-content"><p><strong>{o.score??'—'}/100 research priority.</strong> {o.score_explanation||'Not an admission probability.'}</p>{Object.entries(o.claims||{}).map(([key,claim])=><div className="evidence-quote" key={key}><strong>{key}</strong><SourceBadge claim={claim} reviewed={o.integrity_checked===true&&evidenceCoverage(o)[key]===true}/>{claim?<><a href={claim.url} target="_blank" rel="noreferrer">{o.integrity_checked!==true?'Retrieved source':'Official source'} <ExternalLink size={12}/></a><small>Read {new Date(claim.retrieved_at).toLocaleString()}</small></>:<p>Not established from the sources reviewed.</p>}</div>)}{!o.claims&&Object.entries(o.quotes||{}).map(([key,quote])=><div className="evidence-quote" key={key}><strong>{key}</strong><blockquote>{quote||'Not confirmed.'}</blockquote></div>)}</div></details>
  <MatchDetails opportunity={o} checklist={checklist} onTask={onTask} onResolve={onResolve}/>
  <div className="card-actions"><a href={o.url} target="_blank" rel="noreferrer">{o.integrity_checked!==true?'Source website':'Official website'} <ArrowUpRight size={16}/></a><button className="primary-button" title={o.integrity_checked!==true?'Sage must review this source before Leo can draft from it.':undefined} disabled={busy||!o.id||o.integrity_checked!==true} onClick={()=>onDraft(o)}><FileText size={16}/>{o.integrity_checked!==true?'Review source first':'Prepare draft'}</button></div>
 </aside>;
}

export default function Matches({opportunities,profile={},run,onDraft,onStart,onVerify,onPause,onResume,onFinish,onProfile,busy,sessionId,checklist={},onTask,onResolve,online=true}){
 const [tab,setTab]=useState('top'),[country,setCountry]=useState('all'),[query,setQuery]=useState(''),[compare,setCompare]=useState([]),[comparing,setComparing]=useState(false),[sort,setSort]=useState('fit');
 const [selectedId,setSelectedId]=useState(null),[detailOpen,setDetailOpen]=useState(false),[frozenOrder,setFrozenOrder]=useState(null),[flash,setFlash]=useState([]);
 const listRef=useRef(null),detailRef=useRef(null),scrollTop=useRef(0),lastSeen=useRef(null);
 const finished=Boolean(run?.pipeline?.finished);
 // The top-five view keeps every shortlist slot visible; the badge and the
 // sourced count decide which of them are actually recommendations.
 const top=opportunities.filter(o=>(o.integrity_checked===true||o.identity_verified===true)&&(o.recommended||(o.rank||99)<=5));
 const sourced=top.filter(sourcedRecommendation);
 const allFound=discoveryResults(opportunities,run),pendingLeads=shortlistLeads(allFound,top),countries=[...new Set(allFound.map(o=>o.country).filter(Boolean))];
 const verified=opportunities.filter(o=>o.integrity_checked===true&&sourcedRecommendation(o)).length,checked=countChecked(run);
 const filtered=(tab==='top'?[...top,...pendingLeads]:allFound).filter(o=>(country==='all'||o.country===country)&&`${o.name} ${o.university}`.toLowerCase().includes(query.toLowerCase())).slice().sort((a,b)=>sort==='urgency'?(deadlineInfo(a).status==='Closed'?Number.MAX_SAFE_INTEGER:deadlineInfo(a).date?Date.parse(deadlineInfo(a).date):Number.MAX_SAFE_INTEGER-1)-(deadlineInfo(b).status==='Closed'?Number.MAX_SAFE_INTEGER:deadlineInfo(b).date?Date.parse(deadlineInfo(b).date):Number.MAX_SAFE_INTEGER-1):0);
 // Reading a card freezes the order. New evidence updates the selected card
 // in place; it never re-sorts the list under the reader.
 const ordered=useMemo(()=>{if(!frozenOrder)return filtered;const index=id=>{const at=frozenOrder.indexOf(id);return at<0?Number.MAX_SAFE_INTEGER:at;};return [...filtered].sort((a,b)=>index(a.id)-index(b.id));},[filtered.join('|'),frozenOrder?.join('|')]);
 const selected=ordered.find(o=>o.id===selectedId)||filtered.find(o=>o.id===selectedId)||null;
 const selectedList=allFound.filter(o=>compare.includes(o.id));
 // The detail pane follows the visible list, not the raw event order, so a
 // newly discovered lead never replaces the card the student is reading.
 useEffect(()=>{if(!ordered.length)return;if(selectedId&&ordered.some(o=>o.id===selectedId))return;setSelectedId(ordered[0].id);},[ordered.map(o=>o.id).join('|')]);
 // Opening or changing the selected result starts at the top of the detail,
 // so a full-height phone view never opens halfway down the evidence.
 useEffect(()=>{if(detailOpen)detailRef.current?.scrollTo({top:0});},[detailOpen,selectedId]);
 useEffect(()=>{
  if(!selected){lastSeen.current=null;setFlash([]);return;}
  const findings={funding:JSON.stringify(selected.claims?.funding||null),deadline:JSON.stringify(selected.claims?.deadline||null),reason:selected.reason||''};
  const previous=lastSeen.current;
  if(previous&&previous.id===selected.id){
   const changed=Object.keys(findings).filter(key=>previous.findings[key]!==findings[key]);
   if(changed.length){setFlash(changed);const timer=setTimeout(()=>setFlash([]),1800);lastSeen.current={id:selected.id,findings};return()=>clearTimeout(timer);}
  }
  lastSeen.current={id:selected.id,findings};
 },[selected]);
 function resetOrder(){setFrozenOrder(null);}
 function openResult(id){scrollTop.current=listRef.current?.scrollTop??0;setSelectedId(id);setFrozenOrder(ordered.map(o=>o.id));setDetailOpen(true);}
 function closeResult(){setDetailOpen(false);requestAnimationFrame(()=>{if(listRef.current)listRef.current.scrollTop=scrollTop.current;});}
 const eligibility=o=>o.integrity_checked!==true?o.identity_verified?'Partial evidence':'Checking evidence':({conditional:'Conditional fit',appears_eligible:'Meets checked criteria',not_eligible:'Not currently eligible'}[o.eligibility]||o.eligibility);
 const canFinish=opportunities.some(o=>o.integrity_checked===true)&&!finished;
 return <section className={`workspace-view matches-view ${detailOpen?'overlay-open':''}`}>
  <header className="view-heading"><div><span className="overline">RESEARCHED FOR {profile.name||'YOU'}</span><h1>Your next possibilities</h1><p>{run?.researchBrief?`${run.researchBrief.goal} · ${run.researchBrief.destinations.join(', ')}`:'The programme, the evidence and the next step. One card at a time.'}</p></div><div className="mx-head-actions">{finished&&opportunities.length>0&&<button className="secondary-button" disabled={busy} onClick={onStart}><Compass size={16}/>Start new research</button>}<a className="secondary-button" href={apiUrl(`/api/sessions/${sessionId}/report`)} download><Download size={16}/>Export report</a><a className="secondary-button" href={apiUrl(`/api/sessions/${sessionId}/report.pdf`)} download>Export top five PDF</a></div></header>
  {run?.reopenedFrom&&<div className="draft-notice">Archived snapshot reopened. Source dates are preserved; verify freshness before applying.</div>}
  <div className="research-stats"><div><strong>{run?.foundCount??allFound.length} found</strong><span>10 required</span></div><div><strong>{sourced.length}<small>/5</small></strong><span>Verified recommendations</span></div><div><ShieldCheck size={25}/><span>Every saved claim links<br/>to a source excerpt</span></div></div>
  <RunBanner run={run} online={online} leads={allFound.length} verified={verified} checked={checked} onResume={onResume} onFinish={onFinish} onProfile={onProfile} onStart={onStart} busy={busy} canFinish={canFinish}/>
  {run?.coverage&&!run.coverage.complete&&<div className="draft-notice research-gaps" role="status"><HelpCircle size={19}/><span><strong>Research is still partial.</strong> {run.coverage.suitable??0} potentially suitable (10 required); {run.coverage.ready}/5 recommendations have verified funding, intake dates, entry requirements and application instructions. Open each card to see what remains unconfirmed.</span>{top.length>0&&onVerify&&!finished&&<button className="secondary-button" disabled={busy} onClick={onVerify}><ShieldCheck size={16}/>Verify missing details</button>}</div>}
  {(pendingLeads.length>0||top.length>sourced.length)&&<div className="draft-notice"><HelpCircle size={19}/><span>{top.length>sourced.length?`${top.length-sourced.length} of these colleges ${top.length-sourced.length===1?'is':'are'} shown as source leads because funding or a current intake is not quoted from an official page yet. `:''}{pendingLeads.length?`${pendingLeads.length} additional source lead${pendingLeads.length===1?'':'s'} included for review. `:''}Only colleges with both facts sourced count as recommendations.</span></div>}
  <div className="match-toolbar"><div className="segmented"><button className={tab==='top'?'selected':''} onClick={()=>{setTab('top');resetOrder();}}>Top five <span>{top.length+pendingLeads.length}</span></button><button className={tab==='all'?'selected':''} onClick={()=>{setTab('all');resetOrder();}}>All found <span>{allFound.length}</span></button></div><div className="mx-toolbar-filters"><select aria-label="Sort matches" value={sort} onChange={e=>{setSort(e.target.value);resetOrder();}}><option value="fit">Best fit</option><option value="urgency">Deadline urgency</option></select><select aria-label="Filter by country" value={country} onChange={e=>{setCountry(e.target.value);resetOrder();}}><option value="all">All countries</option>{countries.map(c=><option key={c}>{c}</option>)}</select></div></div>
  {allFound.length>0&&<label className="match-search"><Search size={17}/><input placeholder="Find a program or university" aria-label="Search opportunities" value={query} onChange={e=>{setQuery(e.target.value);resetOrder();}}/>{compare.length>0&&<button onClick={()=>setComparing(!comparing)}><GitCompareArrows size={16}/>Compare {compare.length}</button>}</label>}
  {comparing&&selectedList.length>0&&<div className="comparison-wrap"><table className="comparison-table"><thead><tr><th>Compare</th>{selectedList.map(o=><th key={o.id}>{o.name}<small>{o.university}</small></th>)}</tr></thead><tbody>{[['Funding','funding'],['Deadline','deadline'],['Eligibility','eligibility'],['Why it fits','reason']].map(([label,key])=><tr key={key}><th>{label}</th>{selectedList.map(o=><td key={o.id}>{key==='eligibility'?eligibility(o):key==='funding'?fundingLine(o):key==='deadline'?deadlineLine(o):o[key]}</td>)}</tr>)}</tbody></table></div>}
  {!allFound.length?<div className="empty-state">{(run?.status==='running'||run?.status==='paused')?<><span><Loader2 size={34} className="spin"/></span><h2>{run?.status==='running'?'Your search is running.':'Research is paused.'}</h2><p>{run?.status==='running'?'The first lead appears here as soon as Nova finds a real programme. Nothing is listed before it exists.':'Your saved findings stay here. Resume when you are ready.'}</p>{run?.status==='paused'?<button className="primary-button" onClick={onResume} disabled={busy}>Resume research <Play size={16}/></button>:null}</>:<><span><Compass size={38}/></span><h2>A good match starts with your story.</h2><p>Share your profile and start research. Your team will find real opportunities and check the details before recommending them.</p><button className="primary-button" onClick={onStart} disabled={busy}>Start scholarship research <ArrowRight size={17}/></button></>}</div>
   :!ordered.length?<div className="empty-state compact"><Search size={28}/><h2>No matches in this view</h2><p>{tab==='top'?'Recommendations appear after eligible candidates are ranked. Check All researched for conditional or excluded results.':'Try another country or search term.'}</p><button className="secondary-button" onClick={()=>{setTab('all');setCountry('all');setQuery('');resetOrder();}}>Show all researched</button></div>
   :<div className={`mx-body ${detailOpen?'detail-open':''}`}>
    <div className="mx-list" ref={listRef} onScroll={event=>{scrollTop.current=event.currentTarget.scrollTop;}}>
     <div className="mx-list-head"><span>{ordered.length} result{ordered.length===1?'':'s'}</span><span>Lead · reviewed · verified</span></div>
     {ordered.map((o,i)=><OpportunityRow key={o.id||o.url} opportunity={o} i={i} selected={selected?.id===o.id} finished={finished} compare={compare} onToggleCompare={id=>setCompare(previous=>previous.includes(id)?previous.filter(item=>item!==id):[...previous,id])} onOpen={openResult} onDraft={onDraft} busy={busy} profile={profile}/>)}
    </div>
    {selected?<OpportunityDetail paneRef={detailRef} opportunity={selected} checklist={checklist} onTask={onTask} onResolve={onResolve} onDraft={onDraft} busy={busy} profile={profile} onBack={closeResult} flash={flash}/>:
     <aside className="mx-detail mx-detail-empty-pane"><div className="mx-detail-empty"><FileText size={26}/><h2>Select a result</h2><p>Open a card to see the official source, the supporting passage and the next step.</p></div></aside>}
   </div>}
  {allFound.length>0&&<p className="results-note">A research match does not guarantee admission or funding. Confirm missing details, the current intake, and the official application instructions.</p>}
 </section>;
}
