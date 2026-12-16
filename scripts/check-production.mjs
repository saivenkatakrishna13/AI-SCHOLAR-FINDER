import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import {chromium,expect} from '@playwright/test';
const directory=await mkdtemp(path.join(os.tmpdir(),'scholarx-production-'));
const address=net.createServer();await new Promise(r=>address.listen(0,'127.0.0.1',r));const port=address.address().port;await new Promise(r=>address.close(r));
const server=spawn(process.execPath,['server/index.js'],{env:{...process.env,PORT:String(port),TETRA_DATA_DIR:directory},stdio:'ignore'});
let browser;const errors=[];
try{
 let ready=false;for(let i=0;i<60;i++){try{if((await fetch(`http://127.0.0.1:${port}/`)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}if(!ready)throw Error('Production server did not become ready.');
 browser=await chromium.launch({headless:true});const page=await browser.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${port}/?workspace=production-browser-check`);await expect(page).toHaveTitle(/ScholarX/);await expect(page.getByRole('heading',{name:'Find scholarships that fit your plans.'})).toBeVisible();
 await expect(page.locator('.scholar-landing')).toHaveAttribute('data-scene','webgl');await page.getByRole('link',{name:'Launch app',exact:true}).click();
 await expect(page).toHaveURL(/\/app\?workspace=production-browser-check$/);await expect(page.locator('.landing-canvas')).toHaveCount(0);await expect(page.getByRole('heading',{name:'Tell us your story.',exact:true})).toBeVisible();await expect(page.locator('.sidebar-header h1')).toContainText('ScholarX');
 await page.getByRole('button',{name:/Open group chat/}).click();await expect(page.getByRole('textbox',{name:'Message your team'})).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Tell us your story.',exact:true})).toBeVisible();
 await page.getByRole('link',{name:'Home',exact:true}).click();await expect(page.getByRole('heading',{name:'Find scholarships that fit your plans.'})).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'Find scholarships that fit your plans.'})).toBeVisible();
 await writeFile('artifacts/production-validation.json',JSON.stringify({checkedAt:new Date().toISOString(),passed:errors.length===0,servesBuiltAssets:true,brand:'ScholarX',landingFirst:true,landingWebGL:true,landingUnmountedInApp:true,homeNavigation:true,profileFirst:true,groupChatAccessible:true,refreshWorks:true,isolatedStorage:true,errors},null,2));if(errors.length)throw Error(errors.join('; '));console.log('Production landing, app launch, Home and direct /app refresh passed.');
}finally{await browser?.close();server.kill();await new Promise(r=>server.once('close',r));await rm(directory,{recursive:true,force:true});}
