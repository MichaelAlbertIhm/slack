// Writes apps/cowork-desktop/assets/furniture, the catalogue of the Windows app, from the furniture list.
// Needs `npm ci` and a Playwright installation with Chromium. Run after any change to src/world3d/furniture.
import {mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';

const {chromium}=createRequire(import.meta.url)('playwright');
const out=fileURLToPath(new URL('../../../cowork-desktop/assets/furniture/',import.meta.url));
const server=await createServer({root:fileURLToPath(new URL('../../',import.meta.url)),logLevel:'error',server:{port:0,host:'127.0.0.1'}});
await server.listen();
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage();
  page.on('pageerror',error=>console.error(error));
  await page.goto(server.resolvedUrls.local[0]+'tests/world3d/bake-furniture.html');
  await page.waitForFunction('window.bake');
  const catalog=await page.evaluate(()=>window.bake.catalog);
  // Only this script writes here, and a kind may be gone.
  rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
  for(const {id} of catalog.kinds){
    const url=await page.evaluate(id=>window.bake.sheet(id),id);
    writeFileSync(out+id+'.png',Buffer.from(url.split(',')[1],'base64'));
  }
  const {pieces,...head}=catalog;
  // One line per piece, so that changes can be read.
  writeFileSync(out+'catalog.json',`${JSON.stringify(head).slice(0,-1)},"pieces":[\n${pieces.map(p=>JSON.stringify(p)).join(',\n')}\n]}\n`);
  console.log(`${pieces.length} pieces, ${catalog.kinds.length} kinds`);
}finally{await browser.close();await server.close();}
