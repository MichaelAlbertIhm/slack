import {createHash} from 'node:crypto';
import {defineConfig} from 'vite';

export default defineConfig(({mode})=>{
 const offline=mode==='review';
 return {
  define:{'process.env.NODE_ENV':JSON.stringify('production')},
  build:{
    outDir:offline?'dist-review':'dist',
    lib:offline?{entry:'src/main.tsx',name:'DorkaDesignReview',formats:['iife'],fileName:()=> 'dorka.js'}:false,
    cssCodeSplit:false,
    assetsInlineLimit:0,
    rolldownOptions:{
      onwarn(warning,defaultHandler){
        if(warning.code!=='MODULE_LEVEL_DIRECTIVE')defaultHandler(warning);
      },
      output:offline?undefined:{
        entryFileNames:'dorka.js',
        assetFileNames(asset){
          const file=asset.names[0]??'';
          if(file.endsWith('.css'))return 'dorka-web-design.css';
          const ext=file.split('.').pop();
          if(ext!=='png'&&ext!=='woff2')throw new Error('Unexpected live resource '+file);
          return 'assets/'+createHash('sha256').update(asset.source).digest('hex')+'.'+ext;
        }
      }
    }
  }
 };
});
