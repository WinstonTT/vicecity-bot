import {writeFile,rename} from 'node:fs/promises';
import {ICONES} from './icones.mjs';

// Zones de rôles dans la liste des membres : affiche à part Staff / Modérateurs / Boosters / grands niveaux,
// comme sur les gros serveurs. Idempotent : ne change que ce qui diffère. Icônes de rôle personnalisées (icones.mjs) si le serveur est niveau 2+ (7 boosts).
const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[rôles]',...a);

// [mot-clé dans le nom, icône (niveau 2+)] — ordre = priorité d'affichage conseillée
const ZONES=[
  ['fondateur','fondateur'],['kifflom','fondateur'],['owner','fondateur'],['admin','admin'],
  ['staff','staff'],['moderat','moderateur'],['modo','moderateur'],
  ['server booster','booster'],['booster','booster'],
  ['icone de vice city','vicecity'],['legende','legende'],['veteran','veteran']
];

export async function demarrerRoles(client,guild){
  await guild.roles.fetch();
  const tier=guild.premiumTier;
  const roles=[...guild.roles.cache.values()].filter(r=>r.id!==guild.id).sort((a,b)=>b.position-a.position);
  const liste=roles.map(r=>({nom:r.name,pos:r.position,separe:r.hoist,geree:r.managed,membres:r.members.size,icone:!!r.icon||!!r.unicodeEmoji}));
  await writeFile('roles-liste.json.tmp',JSON.stringify({niveauBoost:tier,boosts:guild.premiumSubscriptionCount,roles:liste},null,1));
  await rename('roles-liste.json.tmp','roles-liste.json');
  log('Niveau de boost : '+tier+' ('+(guild.premiumSubscriptionCount??0)+' boosts) · '+roles.length+' rôles');
  let n=0;
  for(const r of roles){
    const z=ZONES.find(([k])=>norm(r.name).includes(k));
    if(!z)continue;
    const edits={};
    if(!r.hoist)edits.hoist=true;
    if(tier>=2&&!r.icon&&!r.unicodeEmoji&&ICONES[z[1]])edits.icon=Buffer.from(ICONES[z[1]],'base64');
    if(!Object.keys(edits).length)continue;
    try{await r.edit({...edits,reason:'Zones de rôles dans la liste des membres'});n++;log('« '+r.name+' » : '+Object.keys(edits).join(', '))}
    catch(e){log('« '+r.name+' » non modifié : '+e.message)}
  }
  log('Terminé ('+n+' rôle'+(n>1?'s':'')+' modifié'+(n>1?'s':'')+').');
}
