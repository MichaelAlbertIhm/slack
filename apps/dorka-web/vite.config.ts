import { defineConfig } from 'vite';

// An offline review artifact keeps the comparison usable without a service install.
export default defineConfig({
  define: {'process.env.NODE_ENV': JSON.stringify('production')},
  build: {
    lib: {entry:'src/main.tsx',name:'DorkaDesignReview',formats:['iife'],fileName:()=> 'dorka.js'},
    cssCodeSplit:false,
    rolldownOptions: {
      onwarn(warning, defaultHandler) {
        // This is a client-only IIFE; there is no server component boundary to retain.
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE') return;
        defaultHandler(warning);
      },
    },
  },
});
