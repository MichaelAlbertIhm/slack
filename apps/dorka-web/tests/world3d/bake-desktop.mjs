// Writes apps/cowork-desktop/assets/world3d from the web workroom, so both apps show the same room.
// Names of pictures, such as `shade-night`, renew only those. Needs `npm ci` and a Playwright installation with Chromium. Run after any change to src/world3d/room.
import {mkdirSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const {chromium}=createRequire(import.meta.url)('playwright');
const out=fileURLToPath(new URL('../../../cowork-desktop/assets/world3d/',import.meta.url));
// The whole deck with its hull. `far` and `near` bound the distance toward the viewer.
const world={left:-33,right:33,bottom:-21,top:23,ppm:64,far:-32,near:32};

const server=await createServer({root:fileURLToPath(new URL('../../',import.meta.url)),logLevel:'error',server:{port:0,host:'127.0.0.1'}});
await server.listen();
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  page.on('pageerror',error=>console.error(error));
  await page.goto(server.resolvedUrls.local[0]+'tests/world3d/bake-desktop.html?'+new URLSearchParams(world));
  await page.waitForFunction('window.bake');
  mkdirSync(out,{recursive:true});
  const only=process.argv.slice(2);
  for(const name of only.length?only:['deck','depth','space','space-night','space-dusk','shade-night','shade-dusk']){
    const url=await page.evaluate(key=>window.bake[key](),name);
    writeFileSync(out+name+'.png',Buffer.from(url.split(',')[1],'base64'));
  }
  if(!only.length){
    const alarms={};
    for(const id of await page.evaluate(()=>window.bake.rooms)){
      const {picture,...place}=await page.evaluate(id=>window.bake.alarm(id),id);
      alarms[id]=place;
      writeFileSync(out+`alarm-${id}.png`,Buffer.from(picture.split(',')[1],'base64'));
    }
    writeFileSync(out+'alarms.json',JSON.stringify(alarms,null,1)+'\n');
    writeFileSync(out+'moving.json',await page.evaluate(()=>window.bake.moving()));
    writeFileSync(out+'world.json',JSON.stringify(world,null,1)+'\n');
  }
}finally{await browser.close();await server.close();}
