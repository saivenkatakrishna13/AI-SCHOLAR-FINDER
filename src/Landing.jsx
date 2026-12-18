import React,{useEffect,useLayoutEffect,useRef,useSyncExternalStore} from 'react';
import {ArrowDown,ArrowRight,ArrowUpRight,Check,Sun,Moon,BookOpen,Route,ContactRound,Compass,ListChecks,PenLine} from 'lucide-react';
import {AGENTS} from './agents';
import {getAgentSceneSnapshot,subscribeAgentScene} from './agentEvents';
import useThreeScene from './useThreeScene';
import Lenis from 'lenis';
import {gsap} from 'gsap';
import './Landing.css';

const roleIcons = {mira: Route, arjun: ContactRound, nova: Compass, sage: ListChecks, leo: PenLine};
const descriptions = {
  mira:'Plans the run, routes work between agents and recovers when a step fails.',
  arjun:'Reads your resume, marksheet and GitHub to build a profile grounded in your evidence.',
  nova:'Searches the web for real programs and scholarship opportunities that fit your ambitions.',
  sage:'Visits official pages, compares requirements and flags missing evidence.',
  leo:'Drafts a statement of purpose for a recommended match. Yours to review, never auto-submitted.',
};
const journey = [
  ['What can I apply for?','Share the profile you already have. The team searches real programmes instead of guessing names.'],
  ['Why does it fit me?','Each card shows the funding, the intake and one specific reason, with the passage it came from.'],
  ['What do I do next?','Open the official page, answer the one open eligibility question, or start a draft in your own words.'],
];

function savedWorkspace(){
  try{const state=JSON.parse(localStorage.getItem('tetranoodle.workspace.v1')||'{}');return /^[a-zA-Z0-9-]{12,80}$/.test(state.sessionId||'')?state.sessionId:null;}catch{return null;}
}

export default function Landing({appearanceControls,onLaunch,scrollPosition}) {
  const root=useRef(null),canvas=useRef(null),tags=useRef(null);
  const {dark,toggleAppearance}=appearanceControls;
  const sceneStatus=useThreeScene({root,canvas,tags,dark});
  const live=useSyncExternalStore(subscribeAgentScene,getAgentSceneSnapshot);
  const workspace=savedWorkspace();
  useLayoutEffect(() => {
    const element = root.current;
    const motion = gsap.matchMedia();
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      if (scrollPosition.current > 0) return;
      gsap.from(element.querySelectorAll('.landing-hero-copy > *'), {
        y: 12,
        opacity: 0.55,
        stagger: 0.055,
        duration: 0.5,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
    });
    motion.add('(prefers-reduced-motion: no-preference) and (pointer: fine)', () => {
      const scroll = new Lenis({
        wrapper: element,
        content: element,
        lerp: 0.16,
        autoRaf: true,
      });
      return () => scroll.destroy();
    });
    return () => motion.revert();
  }, [scrollPosition]);
  useEffect(()=>{
    const element=root.current; element.scrollTop=scrollPosition.current;
    element.querySelector('h1')?.focus({preventScroll:true});
    const reduce=matchMedia('(prefers-reduced-motion: reduce)');
    const timers=new Set();let played=false;
    const terminal=element.querySelector('.landing-terminal');
    const reveal=element.querySelectorAll('.landing-reveal');
    let observer;
    function showAll(){reveal.forEach(node=>node.classList.add('is-visible'));terminal.querySelectorAll('.landing-log-line').forEach(node=>node.classList.add('is-visible'));}
    if(!('IntersectionObserver' in window)||reduce.matches)showAll();
    else{
      observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
        if(!entry.isIntersecting)return;
        entry.target.classList.add('is-visible');observer.unobserve(entry.target);
        if(entry.target===terminal&&!played){
          played=true;
          terminal.querySelectorAll('.landing-log-line').forEach((node,i)=>{
            const timer=setTimeout(()=>{node.classList.add('is-visible');timers.delete(timer);},i*650);timers.add(timer);
          });
        }
      }),{root:element,threshold:.12});
      reveal.forEach((node,i)=>{node.style.setProperty('--reveal-delay',`${i%5*65}ms`);observer.observe(node);});observer.observe(terminal);
    }
    const changed=()=>{if(reduce.matches){timers.forEach(clearTimeout);timers.clear();observer?.disconnect();showAll();}};
    reduce.addEventListener('change',changed);
    return()=>{scrollPosition.current=element.scrollTop;observer?.disconnect();timers.forEach(clearTimeout);reduce.removeEventListener('change',changed);};
  },[scrollPosition]);
  const tilt=event=>{
    if(event.pointerType!=='mouse'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const node=event.currentTarget,box=node.getBoundingClientRect();
    node.style.setProperty('--spot-x', `${event.clientX-box.left}px`);
    node.style.setProperty('--spot-y', `${event.clientY-box.top}px`);
    node.style.setProperty('--tilt-x',`${-(event.clientY-box.top)/box.height*6+3}deg`);
    node.style.setProperty('--tilt-y',`${(event.clientX-box.left)/box.width*6-3}deg`);
  };
  const untilt=event=>{event.currentTarget.style.setProperty('--tilt-x','0deg');event.currentTarget.style.setProperty('--tilt-y','0deg');};
  const launchUrl=`/app${window.location.search}`;
  const reopenUrl=workspace?`/app?workspace=${workspace}`:null;
  return <main ref={root} className="scholar-landing" data-theme={dark?'dark':'light'} data-scene={sceneStatus} aria-label="ScholarX introduction">
    <a className="landing-skip" href="#landing-launch">Skip to launch</a>
    <div className="landing-scene" aria-hidden="true">
      <div className="landing-scene-fallback" data-stack="">
        <div className="stack-shadow"/>
        <div className="stack-card stack-excerpt"><span>OFFICIAL SOURCE · EXCERPT</span><i/><i/><i/><b>“The award covers full tuition for the 2027 intake.”</b></div>
        <div className="stack-card stack-shortlist"><span>SHORTLIST · 10 FOUND</span><i/><i/><i/></div>
        <div className="stack-card stack-profile"><span>SAMPLE PROFILE</span><em>A</em><b>Anika Rao</b><i/><i/></div>
      </div>
      <canvas ref={canvas} className="landing-canvas"/>
      <div ref={tags} className="landing-tags"/>
    </div>
    <header className="landing-nav">
      <a className="landing-logo" href="/" aria-label="ScholarX Home">Scholar<i>X</i></a>
      <nav aria-label="Introduction navigation">
        <a className="landing-nav-story" href="#landing-agents">The team</a>
        <button className="landing-icon" aria-label={dark?'Switch to light mode':'Switch to dark mode'} onClick={toggleAppearance}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>
        {reopenUrl&&<a className="landing-nav-reopen" href={reopenUrl} onClick={onLaunch}>My workspace</a>}
        <a className="landing-btn landing-nav-launch" href={launchUrl} onClick={onLaunch}>Launch app <ArrowUpRight size={15}/></a>
      </nav>
    </header>

    <section className="landing-section landing-hero" aria-labelledby="landing-title">
      <div className="landing-hero-copy">
        <div className="landing-eyebrow"><span/> SCHOLARSHIP RESEARCH, WITH EVIDENCE</div>
        <h1 id="landing-title" tabIndex={-1}>Find scholarships that <em>fit your plans.</em></h1>
        <p className="landing-lead">Start with what you already have. Five research agents find real programmes, read the official pages, and show you the funding, the deadline and what is still unconfirmed.</p>
        <div className="landing-actions">
          <a className="landing-btn" href={launchUrl} onClick={onLaunch}>Start my search <ArrowRight size={17}/></a>
          {reopenUrl?<a className="landing-text-link landing-reopen" href={reopenUrl} onClick={onLaunch}><BookOpen size={15}/>Reopen my workspace</a>:<a className="landing-text-link" href="#landing-agents">How it works <ArrowDown size={15}/></a>}
        </div>
        <div className="landing-trust"><span><Check size={12}/> Official sources</span><span><Check size={12}/> Funding shown with its evidence</span><span><Check size={12}/> Nothing submitted for you</span></div>
      </div>
      {(live.status==='running'||live.status==='interrupted')&&<div className="landing-scene-caption"><span className="landing-scene-dot"/>{live.status==='running'?'Your research team is working':'Findings saved · research interrupted'}</div>}
      <a className="landing-scroll" href="#landing-agents">SEE HOW THE RESEARCH WORKS <ArrowDown size={14}/></a>
    </section>

    <section id="landing-agents" className="landing-section landing-team" aria-labelledby="landing-team-title">
      <div className="landing-eyebrow landing-reveal">YOUR RESEARCH TEAM</div>
      <h2 id="landing-team-title" className="landing-reveal">Meet the agents behind your search.</h2>
      <p className="landing-lead landing-reveal">Follow your profile from the first search through source checks and application drafting.</p>
      <div className="landing-grid">{AGENTS.map(agent => {
        const Icon = roleIcons[agent.id];
        return <article key={agent.id} className="landing-card landing-agent-card landing-reveal" onPointerMove={tilt} onPointerLeave={untilt}>
        <div className="landing-card-top"><span className="landing-avatar">{agent.initial}</span><Icon size={19} strokeWidth={1.5} aria-hidden="true" className="landing-role-icon"/></div>
        <h3>{agent.name}</h3><span className="landing-role">{agent.role}</span><p>{descriptions[agent.id]}</p>
      </article>;
      })}</div>
    </section>

    <section className="landing-section landing-journey" aria-labelledby="landing-journey-title">
      <div className="landing-eyebrow landing-reveal">02 / THE DECISION</div>
      <h2 id="landing-journey-title" className="landing-reveal">From “what can I apply for?”<br/><em>to what to do next.</em></h2>
      <div className="landing-steps">{journey.map(([title,copy],i)=><article key={title} className="landing-card landing-reveal" onPointerMove={tilt} onPointerLeave={untilt}><div className="landing-step-number">0{i+1}<ArrowUpRight size={18}/></div><h3>{title}</h3><p>{copy}</p></article>)}</div>
    </section>

    <section className="landing-section landing-recovery" aria-labelledby="landing-recovery-title">
      <div className="landing-recovery-copy"><div className="landing-eyebrow landing-reveal">03 / BUILT TO RECOVER</div><h2 id="landing-recovery-title" className="landing-reveal">A closed door.<br/><em>Another way forward.</em></h2><p className="landing-lead landing-reveal">When a source fails, the swarm looks for alternatives. Verified findings stay saved, evidence gaps stay visible, and you can resume where you left off.</p><span className="landing-example-note landing-reveal">Illustrative workflow · your results depend on your profile and available sources.</span></div>
      <div className="landing-terminal" role="region" aria-label="Example failure recovery workflow">
        <div className="landing-terminal-head"><span><i/><i/><i/></span><span>RECOVERY / EXAMPLE</span></div>
        <div className="landing-log-line"><b>[Mira]</b> Plan: profile → search → verify → draft</div>
        <div className="landing-log-line"><b>[Arjun]</b> Documents read · profile facts extracted</div>
        <div className="landing-log-line"><b>[Nova]</b> <span className="landing-error">Source unavailable</span> → trying an alternative</div>
        <div className="landing-log-line"><b>[Nova]</b> <span className="landing-success">Alternative sources collected</span></div>
        <div className="landing-log-line"><b>[Sage]</b> Requirements compared · missing evidence flagged</div>
        <div className="landing-log-line"><b>[Leo]</b> Draft saved · placeholders marked for review</div>
        <div className="landing-log-line"><b>[Mira]</b> <span className="landing-success">Findings saved. Ready to resume.</span></div>
        <span className="landing-terminal-cursor" aria-hidden="true">▍</span>
      </div>
    </section>

    <section id="landing-launch" className="landing-section landing-launch" aria-labelledby="landing-launch-title">
      <div className="landing-eyebrow landing-reveal">YOUR FUTURE IS STILL UNWRITTEN</div>
      <h2 id="landing-launch-title" className="landing-reveal">Your next step is<br/><em>closer than you think.</em></h2>
      <p className="landing-lead landing-reveal">Real opportunities. Official sources. Your agents are ready.</p>
      <div className="landing-reveal"><a className="landing-btn" href={launchUrl} onClick={onLaunch}>Start with ScholarX <ArrowUpRight size={17}/></a></div>
    </section>
    <footer className="landing-footer"><a className="landing-logo" href="/">Scholar<i>X</i></a><p>Check official sources before applying.<br/>Drafts only. No applications are submitted for you.</p><span>YOUR NEXT CHAPTER ↗</span></footer>
  </main>;
}
