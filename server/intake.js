import {randomUUID} from 'node:crypto';
import {structured} from './groq.js';
import {missingEssentials,PROFILE_FIELDS,labeledProfileFacts} from './profile.js';

export const REQUIRED_QUESTIONS={degree:'What is your current degree and field of study (for example, final-year B.Tech Computer Science)?',target_degree:'What degree and subject would you like to pursue next (for example, a master’s in Computer Science)?',countries:'Which countries would you like us to focus on?'};
const norm=value=>String(value||'').replace(/\s+/g,' ').trim().toLowerCase();
export function supportedIntakeFields(fields,message){
 const text=norm(message),patch={};
 for(const f of Array.isArray(fields)?fields:[]){
  if(!f||!PROFILE_FIELDS.includes(f.key)||typeof f.value!=='string'||typeof f.quote!=='string')continue;
  const value=norm(f.value),quote=norm(f.quote);
  if(value.length<2||value.includes('?')||!text.includes(quote)||!quote.includes(value)||/^(?:unknown|not (?:sure|known|supplied)|i don.?t know|unsure|skip|n\/?a|yes|no)$/i.test(value))continue;
  patch[f.key]=f.value.trim().slice(0,1000);
 }
 return patch;
}
const numeric=value=>{const match=String(value||'').match(/-?\d+(?:[.,]\d+)?/);return match?Number(match[0].replace(',','.')):null;};
const sameValue=(a,b)=>{const x=numeric(a),y=numeric(b);return x!==null&&y!==null?x===y:norm(a)===norm(b);};
// A document conflict is a question the student can answer, never a silent dead
// end. Every branch persists a reply from Arjun that either confirms a supported
// correction or states exactly how to resolve the disagreement.
export function resolveProfileConflict(session,message,emit){
 const conflicts=Array.isArray(session.profileConflicts)?session.profileConflicts:[];
 if(!conflicts.length)return false;
 const conflict=conflicts[0],key=String(conflict.key||'detail');
 const label={cgpa:'academic score',intake_term:'intake term',funding_need:'funding need',cgpa_scale:'grade scale',target_degree:'target degree'}[key]||key.replaceAll('_',' ');
 const saved=conflict.profile_value,document=conflict.document_value,source=conflict.source||'your uploaded document';
 const said=numeric(message);
 let content,resolved=false;
 if(said!==null&&sameValue(message,document)){
  session.profile[conflict.key]=document;
  session.documentProfileFields||={};session.documentProfileFields[conflict.key]=document;
  session.profileConflicts=conflicts.filter(item=>item.key!==conflict.key);
  emit({type:'profile',profile:session.profile});
  content=`Confirmed. I saved your ${label} as **${document}** because ${source} states “${conflict.quote||document}”. ${session.profileConflicts.length?'One more saved detail still conflicts with your documents.':'Your saved profile and your document now agree.'}`;
  resolved=true;
 }else if(said!==null&&sameValue(message,saved)){
  content=`I kept **${saved}** as your saved ${label}, but ${source} still states **${document}**. To resolve this: replace or remove ${source} in Documents if it is wrong, or reply with the correct value. Research will not start while the two disagree.`;
 }else if(said!==null){
  content=`I can replace your ${label} only with a value your document supports. ${source} states **${document}**, and your saved value is **${saved}**. Reply “The correct value is ${document}” if the document is right, or replace ${source} in Documents if it is wrong.`;
 }else{
  content=`Your saved ${label} is **${saved}**, but ${source} states **${document}**. To resolve this, reply with the correct value (for example “The correct value is ${document}”), or replace ${source} in Documents. Research starts only after the two agree.`;
 }
 emit({type:'message',message:{agent:'arjun',content}});
 return resolved;
}
export async function readIntakeAnswer(session,message,{signal,emit}={}){
 const labeled=labeledProfileFacts(message);
 if(labeled.length)return {profile:supportedIntakeFields(labeled,message),reply:'Thanks, I’ve saved the details you supplied.'};
 const data=await structured('arjun',`Read the student's latest reply to your required-profile question. Return {fields:[{key,value,quote}],reply:string}. Allowed keys: ${PROFILE_FIELDS.join(', ')}. Extract only facts explicitly stated in LATEST_REPLY. Values and quotes must be exact text from that reply. Do not infer nationality, grade equivalence, country names, subject or degree level. Current profile and pending question provide context only, never new facts. If the student asks a question or is unsure, answer briefly in reply and leave unanswered fields absent. Do not turn "I don't know", "skip", a question or a yes/no reply into a profile value. Keep reply to 1-2 short sentences without questions, source claims or requests for additional details; the server appends one required question. No opportunity research yet.`,{CURRENT_PROFILE:session.profile,PENDING_QUESTION:session.pendingQuestion,LATEST_REPLY:message},{signal,emit,maxTokens:900});
 return {profile:supportedIntakeFields(data.fields,message),reply:typeof data.reply==='string'?data.reply.slice(0,500):'Thanks, I’ve saved the details you supplied.'};
}
export function advanceIntake(session,emit,{reply=''}={}){
 const missing=missingEssentials(session.profile),question=missing[0];
 session.intake={active:!!question,requestedResearch:true,missing,updatedAt:Date.now()};
 session.pendingQuestion=question||null;
 const introduction=reply?reply.split(/(?<=[.!?])\s+/).filter(s=>!s.includes('?')).join(' ').trim():'';
 if(!question){
  emit({type:'message',message:{agent:'arjun',content:`${introduction?introduction+'\n\n':''}Your required profile details are ready. I’m handing them to Nova to begin research. Missing grades, nationality, language results and funding details will stay unknown until you supply them.`}});
  return true;
 }
 session.run={...(session.run||{id:randomUUID(),startedAt:Date.now(),target:10}),status:'needs_input',stage:'profile',progress:5,finalizing:false,message:'Arjun is waiting for one required profile detail.'};
 emit({type:'run',run:session.run});
 emit({type:'message',message:{agent:'arjun',content:`${introduction?introduction+'\n\n':'Before Nova starts searching, I need a little more about your plans.\n\n'}${REQUIRED_QUESTIONS[question]}`}});
 return false;
}
