import {readFile,writeFile,rename} from 'node:fs/promises';
import {EMOJIS} from './emojis-data.mjs';

// Remplace les emojis du serveur par le jeu « vc_* » (une seule fois). Les anciens sont sauvegardés (noms + liens)
// dans emojis-anciens.json. Nécessite la permission « Gérer les expressions » pour le rôle du bot.
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[emojis]',...a);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v,null,1));await rename(f+'.tmp',f)}
const LIMITE={0:50,1:100,2:150,3:250};

export async function demarrerEmojis(client,guild){
  if((await lire('emojis-fait.json',null))?.version===1)return;
  if(!guild.members.me?.permissions.has('ManageGuildExpressions')){
    log('Permission « Gérer les expressions » manquante pour le rôle du bot : emojis non remplacés (réessai au prochain démarrage).');return}
  await guild.emojis.fetch();
  const anciens=[...guild.emojis.cache.values()];
  await ecrire('emojis-anciens.json',anciens.map(e=>({nom:e.name,id:e.id,anime:e.animated,url:e.imageURL()})));
  let supp=0;
  for(const e of anciens){
    if(e.managed)continue;
    try{await e.delete('Remplacement par le jeu d’emojis Vice City FR');supp++;await pause(400)}catch(err){log('Suppression de :'+e.name+' impossible : '+err.message)}
  }
  log(supp+' ancien(s) emoji(s) supprimé(s).');
  const places=LIMITE[guild.premiumTier]??50;
  let ok=0,ko=0;
  for(const [nom,b64] of Object.entries(EMOJIS)){
    if(guild.emojis.cache.some(e=>e.name===nom)){ok++;continue}
    try{await guild.emojis.create({attachment:Buffer.from(b64,'base64'),name:nom,reason:'Jeu d’emojis Vice City FR'});ok++;await pause(1200)}
    catch(err){ko++;log(nom+' : '+err.message)}
  }
  log('Terminé : '+ok+' ajouté(s), '+ko+' échec(s) (limite du serveur : '+places+' emojis).');
  if(ok>=Math.min(40,Object.keys(EMOJIS).length)||ko===0)await ecrire('emojis-fait.json',{version:1,ok,ko,date:new Date().toISOString()});
}
