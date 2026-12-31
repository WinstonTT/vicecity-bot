import {Events} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

// Serveur « Le QG de Winston » : quand un membre prend le rôle GTA & RP,
// il reçoit en privé l'invitation du serveur GTA 6 Vice City FR (une seule fois, et pas s'il y est déjà).
const QG='1354713060232790118';
const GTA='1570512081743249588';
const INVITE='https://discord.gg/eRYPbAV8QR';
const FICHIER='qg-gta-dm.json';
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[qg]',...a);

export async function demarrerQG(client){
  let deja=new Set();
  try{deja=new Set(JSON.parse(await readFile(FICHIER,'utf8')))}catch{}
  const sauver=async()=>{await writeFile(FICHIER+'.tmp',JSON.stringify([...deja]));await rename(FICHIER+'.tmp',FICHIER)};

  client.on(Events.GuildMemberUpdate,async(avant,apres)=>{
    try{
      if(apres.guild.id!==QG||apres.user.bot||deja.has(apres.id))return;
      const role=apres.guild.roles.cache.find(r=>norm(r.name).includes('gta'));
      if(!role||!apres.roles.cache.has(role.id)||(!avant.partial&&avant.roles.cache.has(role.id)))return;
      const gta=client.guilds.cache.get(GTA);
      if(gta){try{await gta.members.fetch(apres.id);deja.add(apres.id);await sauver();return}catch{}}
      await apres.send({content:
        '🌴 **Salut '+apres.displayName+' !** Tu as pris le rôle GTA & RP sur Le QG de Winston.\n'+
        'Viens aussi sur notre serveur **GTA 6 Vice City FR** : actus GTA 6, recherche de crew pour le mode en ligne, RP, giveaways et soirées vocales.\n'+
        '👉 '+INVITE,allowedMentions:{parse:[]}});
      deja.add(apres.id);await sauver();
      log('Invitation GTA 6 envoyée en privé à',apres.user.tag);
    }catch(e){log('MP impossible pour',apres.user?.tag,':',e.message)}
  });
  log('Invitation GTA 6 en MP active (rôle GTA & RP du QG).');

  // Journal des commandes : chaque commande slash utilisée sur le QG (tous bots confondus)
  // est notée dans le salon staff « logs-commandes », à part des autres logs.
  const vues=new Set();
  client.on(Events.MessageCreate,async m=>{
    try{
      if(m.guildId!==QG)return;
      const meta=m.interactionMetadata,old=m.interaction;
      if(!meta&&!old)return;
      const id=meta?.id||old?.id;if(!id||vues.has(id))return;
      vues.add(id);if(vues.size>500)vues.delete(vues.values().next().value);
      const salon=m.guild.channels.cache.find(c=>c.isTextBased()&&norm(c.name).includes('logs-commandes'));
      if(!salon||m.channelId===salon.id)return;
      const qui=meta?.user||old?.user;
      const cmd=old?.commandName||meta?.name||'commande';
      await salon.send({content:'🧾 <@'+qui?.id+'> ('+(qui?.tag||qui?.username||'?')+') a utilisé **/'+cmd+'** ('+m.author.username+') dans <#'+m.channelId+'> · '+m.url,allowedMentions:{parse:[]}});
    }catch(e){log('Log commande impossible :',e.message)}
  });
  log('Journal des commandes actif (#logs-commandes).');
}
