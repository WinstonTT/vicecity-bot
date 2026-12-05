import {readFile,writeFile,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';

// Mise à jour automatique : toutes les 5 min, compare manifest.json du dépôt GitHub (voir update.json)
// aux fichiers locaux, télécharge ce qui a changé (.mjs uniquement), puis redémarre le bot (relancé par run.mjs).
// Jamais touchés : .env, fichiers .json d'état, config.json, run.mjs.
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[maj]',...a);
const OK=/^[a-z0-9-]+\.mjs$/,INTERDIT=new Set(['run.mjs']);
const sha=b=>createHash('sha256').update(b).digest('hex');

export async function demarrerUpdater(){
  let cfg={repo:'WinstonTT/vicecity-bot',branch:'main'};try{cfg={...cfg,...JSON.parse(await readFile('update.json','utf8'))}}catch{}
  const base='https://raw.githubusercontent.com/'+cfg.repo+'/'+(cfg.branch||'main')+'/';
  const H=process.env.GITHUB_TOKEN?{Authorization:'token '+process.env.GITHUB_TOKEN}:{};   // seulement si le dépôt est privé
  const get=async(u,o={})=>{const r=await fetch(u,{...o,headers:{...(o.headers||{}),...H}});return(r.status===404||r.status===401)&&H.Authorization?fetch(u,{...o,headers:o.headers||{}}):r};
  async function verifier(){
    try{
      const r=await get(base+'manifest.json?t='+Date.now(),{headers:{'Cache-Control':'no-cache'}});
      if(!r.ok)return void log('Manifeste inaccessible (HTTP '+r.status+')');
      const man=await r.json(),aTelecharger=[];
      for(const [nom,h] of Object.entries(man.files??{})){
        if(!OK.test(nom)||INTERDIT.has(nom)||!/^[0-9a-f]{64}$/.test(h))continue;
        let local=null;try{local=sha(await readFile(nom))}catch{}
        if(local!==h)aTelecharger.push([nom,h]);
      }
      if(!aTelecharger.length)return;
      const lot=[];
      for(const [nom,h] of aTelecharger){
        const f=await get(base+nom+'?t='+Date.now());
        if(!f.ok)throw new Error(nom+' : HTTP '+f.status);
        const buf=Buffer.from(await f.arrayBuffer());
        if(sha(buf)!==h)throw new Error(nom+' : empreinte différente (cache GitHub ?), on réessaie plus tard');
        lot.push([nom,buf]);
      }
      for(const [nom,buf] of lot){await writeFile(nom+'.tmp',buf);await rename(nom+'.tmp',nom)}
      log('Mis à jour : '+lot.map(x=>x[0]).join(', ')+' — redémarrage…');
      setTimeout(()=>process.exit(0),1500);
    }catch(e){log('Erreur :',e.message)}
  }
  setInterval(verifier,5*60*1000);setTimeout(verifier,20000);
  log('Mises à jour automatiques actives ('+cfg.repo+').');
}
