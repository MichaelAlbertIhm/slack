import {createHash} from 'node:crypto';
import {defineConfig,type Plugin} from 'vite';

// The host serves exactly these scripts. Another chunk would build, then fail to load.
const served:Plugin={name:'dorka-served-scripts',generateBundle(_,bundle){
 for(const file of Object.keys(bundle))if(file.endsWith('.js')&&!['dorka.js','dorka-3d.js'].includes(file))this.error('Unexpected live chunk '+file);
}};

export default defineConfig(({mode})=>{
 const offline=mode==='review';
 return {
  plugins:offline?[]:[served],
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
        chunkFileNames:chunk=>chunk.name==='open'?'dorka-3d.js':'[name].js',
        assetFileNames(asset){
          const file=asset.names[0]??'';
          if(file.endsWith('.css'))return 'dorka-web-design.css';
          const ext=file.split('.').pop();
          if(!['png','woff2','glb'].includes(ext??''))throw new Error('Unexpected live resource '+file);
          return 'assets/'+createHash('sha256').update(asset.source).digest('hex')+'.'+ext;
        }
      }
    }
  }
 };
});
