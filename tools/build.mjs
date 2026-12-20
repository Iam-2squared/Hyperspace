import {build} from 'esbuild'
import {cp,copyFile,mkdir,rm} from 'node:fs/promises'
await rm('dist',{recursive:true,force:true})
await mkdir('dist/site',{recursive:true})
await cp('public','dist/site',{recursive:true,filter:name=>!name.includes('hangar')})
await copyFile('node_modules/three/LICENSE','dist/site/three-license.txt')
await copyFile('node_modules/@fontsource/oxanium/LICENSE','dist/site/oxanium-license.txt')
await copyFile('node_modules/@fontsource/oxanium/files/oxanium-latin-600-normal.woff2','dist/site/oxanium.woff2')
for(const [source,out] of [['src/main.js','site/game.js'],['server/worker.js','worker.js']]){
  await build({entryPoints:[source],bundle:true,format:'esm',minify:out.startsWith('site'),outfile:'dist/'+out,target:'es2022',legalComments:'inline'})
}
