// Lanceur 24/7 : au démarrage (et à chaque redémarrage) il télécharge les fichiers à jour depuis GitHub,
// puis lance principal.mjs et le relance s'il s'arrête (mise à jour, plantage).
// Commande de démarrage chez l'hébergeur : node index.mjs
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[lanceur]',...a);
let cfg={repo:'WinstonTT/vicecity-bot',branch:'main'};
try{cfg={...cfg,...JSON.parse(await readFile('update.json','utf8'))}}catch{}
const BASE=process.env.UPDATE_BASE||('https://raw.githubusercontent.com/'+cfg.repo+'/'+cfg.branch+'/');
const H=process.env.GITHUB_TOKEN?{Authorization:'token '+process.env.GITHUB_TOKEN}:{};
const get=async(u,o={})=>{const r=await fetch(u,{...o,headers:{...(o.headers||{}),...H}});return(r.status===404||r.status===401)&&H.Authorization?fetch(u,{...o,headers:o.headers||{}}):r};
const OK=/^[a-z0-9-]+\.mjs$/,sha=b=>createHash('sha256').update(b).digest('hex');

async function mettreAJour(){
  try{
    const r=await get(BASE+'manifest.json?t='+Date.now(),{headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(30000)});
    if(!r.ok)return void log('Manifeste inaccessible (HTTP '+r.status+(r.status===404?' : dépôt privé sans GITHUB_TOKEN ?':'')+') — on garde les fichiers actuels.');
    const man=await r.json(),lot=[];
    for(const [nom,h] of Object.entries(man.files??{})){
      if(!OK.test(nom)||!/^[0-9a-f]{64}$/.test(h))continue;
      let local=null;try{local=sha(await readFile(nom))}catch{}
      if(local===h)continue;
      if(nom==='index.mjs')continue;      // ce lanceur ne se remplace pas lui-même en cours d'exécution
      const f=await get(BASE+nom+'?t='+Date.now(),{signal:AbortSignal.timeout(60000)});
      if(!f.ok)throw new Error(nom+' : HTTP '+f.status);
      const buf=Buffer.from(await f.arrayBuffer());
      if(sha(buf)!==h)throw new Error(nom+' : empreinte différente (cache GitHub ?)');
      lot.push([nom,buf]);
    }
    for(const [nom,buf] of lot){await writeFile(nom+'.tmp',buf);await rename(nom+'.tmp',nom)}
    if(lot.length)log('Fichiers mis à jour : '+lot.map(x=>x[0]).join(', '));
  }catch(e){log('Mise à jour impossible :',e.message,'— on garde les fichiers actuels.')}
}

// Première installation : restaure les fichiers d'état (giveaway, niveaux, panneaux) depuis la variable ETAT_INITIAL.
// N'écrase jamais un fichier existant.
async function restaurerEtat(){
  const b=process.env.ETAT_INITIAL;if(!b)return;
  try{
    const o=JSON.parse(Buffer.from(b,'base64').toString('utf8'));let n=0;
    for(const [nom,txt] of Object.entries(o)){
      if(!/^[a-z0-9-]+\.json$/.test(nom)||typeof txt!=='string'||existsSync(nom))continue;
      await writeFile(nom,txt);n++;
    }
    if(n)log(n+' fichier(s) d’état restauré(s) depuis ETAT_INITIAL.');
  }catch(e){log('Restauration de l’état impossible :',e.message)}
}
async function lancer(){
  await restaurerEtat();
  await mettreAJour();
  if(!existsSync('principal.mjs')){log('principal.mjs absent : nouvelle tentative dans 60 s.');return void setTimeout(lancer,60000)}
  const t=Date.now();
  const p=spawn(process.execPath,[...(existsSync('.env')?['--env-file=.env']:[]),'principal.mjs'],{stdio:'inherit',env:process.env});
  p.on('exit',code=>{
    const vite=Date.now()-t<15000;
    log('Bot arrêté (code '+code+'), relance dans '+(vite?30:3)+' s…');
    setTimeout(lancer,vite?30000:3000);
  });
}
for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>process.exit(0));
lancer();
