// HTTP coverage for the two routes the interface depends on before any
// research starts: the fictional demo profile and the server status payload.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const directory=await mkdtemp(path.join(os.tmpdir(),'scholarx-status-'));
process.env.TETRA_DATA_DIR=directory;
process.env.VERCEL='1';               // the test owns the listener
process.env.GROQ_KEYS='synthetic-status-key';
process.env.GROQ_API_KEY_MIRA=process.env.GROQ_API_KEY_MIRA||'';
process.env.GROQ_SCRAPLING_URL='';

const {app}=await import('../server/index.js');
const {assertStudentProfile}=await import('../shared/models.js');
const server=app.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{server.close();await rm(directory,{recursive:true,force:true});});

async function get(pathname){
  const response=await fetch(base+pathname);
  const text=await response.text();
  let json=null;try{json=JSON.parse(text);}catch{/* not JSON */}
  return {status:response.status,json,text,response};
}

test('GET /api/status reports provider, per-role models, keys, scraper and storage shape',async()=>{
  const result=await get('/api/status');
  assert.equal(result.status,200);
  const body=result.json;
  assert.equal(typeof body.live,'boolean','live is a real boolean, not a key value');
  assert.equal(body.provider,'Groq');
  assert.equal(typeof body.model,'string');
  assert.deepEqual(Object.keys(body.agents).sort(),['arjun','leo','mira','nova','sage']);
  assert.ok(Object.values(body.agents).every(value=>typeof value==='boolean'),'each role reports configured or missing');
  assert.deepEqual(Object.keys(body.models).sort(),['arjun','leo','mira','nova','sage']);
  assert.ok(Object.values(body.models).every(value=>typeof value==='string'&&value.length>0),'each role resolves to a model name');
  assert.equal(typeof body.scrapling,'boolean','scraper readiness is reported');
  assert.equal(body.storage,'local-disk');
  assert.doesNotMatch(result.text,/synthetic-status-key/,'credential values never leave the server');
});

test('GET /api/demo-profile returns a valid fictional profile',async()=>{
  const first=await get('/api/demo-profile');
  assert.equal(first.status,200);
  assert.equal(first.json.fictional,true,'the payload is labelled fictional');
  const profile=first.json.profile;
  assert.equal(typeof profile,'object');
  assert.doesNotThrow(()=>assertStudentProfile(profile),'the fixture obeys the same profile contract as a real session');
  assert.ok(profile.name&&profile.degree,'the fixture has a readable student name and degree');
  assert.ok(profile.countries,'the fixture has a destination preference');
  const second=await get('/api/demo-profile');
  assert.deepEqual(second.json,first.json,'the fixture is stable between requests');
  assert.doesNotMatch(first.text,/GROQ|api[_-]?key/i,'no provider detail is exposed');
});

test('a created student is persisted under the configured storage directory',async()=>{
  const created=await fetch(base+'/api/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile:{name:'Fictional Storage Student',degree:'B.Tech',target_degree:'M.Sc',countries:'Canada'}})});
  assert.equal(created.status,201);
  const state=await created.json();
  const files=await readdir(directory);
  assert.ok(files.includes(`${state.sessionId}.json`),`expected ${state.sessionId}.json in the data directory`);
  const saved=JSON.parse(await readFile(path.join(directory,`${state.sessionId}.json`),'utf8'));
  assert.equal(saved.profile.name,'Fictional Storage Student');
  const readBack=await get(`/api/sessions/${state.sessionId}`);
  assert.equal(readBack.json.profile.name,'Fictional Storage Student');
});
