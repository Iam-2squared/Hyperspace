import {build} from 'esbuild'
import {cp,mkdir,rm} from 'node:fs/promises'
await rm('dist',{recursive:true,force:true})
await mkdir('dist/site',{recursive:true})
await cp('public','dist/site',{recursive:true})
for(const [source,out] of [['src/main.js','site/game.js'],['server/worker.js','worker.js']]){
  await build({entryPoints:[source],bundle:true,format:'esm',minify:out.startsWith('site'),outfile:'dist/'+out,target:'es2022',legalComments:'inline'})
}
