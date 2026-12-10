import {build} from 'vite';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'../../evidence/essential-20261210/web-fixture');
await build({configFile:false,root,define:{'process.env.NODE_ENV':JSON.stringify('production')},build:{outDir:out,emptyOutDir:false,lib:{entry:path.join(root,'tests/task-fixture.tsx'),name:'TaskFixture',formats:['iife'],fileName:()=> 'fixture.js'},cssCodeSplit:false,rolldownOptions:{onwarn(w,d){if(w.code!=='MODULE_LEVEL_DIRECTIVE')d(w);}}}});
const css=await readFile(path.join(out,'dorka-web-design.css'),'utf8'),js=await readFile(path.join(out,'fixture.js'),'utf8');
await writeFile(path.join(out,'index.html'),`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Dorka 작업 복구 화면 검증</title><style>${css.replaceAll('</style','<\\/style')}</style><body><div id="root"></div><script>${js.replaceAll('</script','<\\/script')}</script></body></html>`);
