import {ChannelType,PermissionFlagsBits as P} from 'discord.js';
import {writeFile,rename,readFile} from 'node:fs/promises';
const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[salons]',...a);
// Salons où personne n'écrit : lecture seule pour les membres (le bot et le staff gardent la main).
const LECTURE_SEULE=['reglement','bienvenue','niveaux','boosters','sortie-gta6'];
export async function demarrerSalons(client,guild){
  await guild.channels.fetch();
  const ev=guild.roles.everyone;
  for(const c of guild.channels.cache.values()){
    try{
      if(c.type===ChannelType.GuildText&&LECTURE_SEULE.some(k=>norm(c.name).includes(k))){
        const deja=!c.permissionsFor(ev).has(P.SendMessages);
        if(deja){continue}
        await c.permissionOverwrites.edit(client.user.id,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true});
        await c.permissionOverwrites.edit(ev,{SendMessages:false,SendMessagesInThreads:false,CreatePublicThreads:false,CreatePrivateThreads:false});
        log('Lecture seule : #'+c.name);
      }
      if(c.type===ChannelType.GuildText&&norm(c.name).includes('contact-staff')&&c.permissionsFor(ev).has(P.SendMessages)){
        // Les tickets sont des fils privés : on bloque l'écriture dans le salon, pas dans les fils.
        await c.permissionOverwrites.edit(client.user.id,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true,CreatePrivateThreads:true,SendMessagesInThreads:true});
        await c.permissionOverwrites.edit(ev,{SendMessages:false,CreatePublicThreads:false,CreatePrivateThreads:false});
        log('Salon des tickets : boutons seulement, #'+c.name);
      }
      if(c.type===ChannelType.GuildVoice&&norm(c.name).startsWith('membres')&&c.permissionsFor(ev).has(P.Connect)){
        await c.permissionOverwrites.edit(ev,{Connect:false});
        log('Compteur non rejoignable : '+c.name);
      }
    }catch(e){console.error('Salons #'+c.name+' :',e.message)}
  }
  // Lien d'invitation permanent (créé une seule fois) pour la promotion du serveur
  try{
    let inv=null;try{inv=JSON.parse(await readFile('invitation.json','utf8'))}catch{}
    if(!inv?.url){
      const salon=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).includes('bienvenue'));
      if(salon){
        const i=await salon.createInvite({maxAge:0,maxUses:0,unique:false,reason:'Lien permanent pour la promotion du serveur'});
        await writeFile('invitation.json.tmp',JSON.stringify({url:'https://discord.gg/'+i.code}));await rename('invitation.json.tmp','invitation.json');
        log('Invitation permanente créée');
      }
    }
  }catch(e){console.error('Invitation :',e.message)}
  const T={[ChannelType.GuildText]:'texte',[ChannelType.GuildAnnouncement]:'annonces',[ChannelType.GuildVoice]:'vocal',[ChannelType.GuildForum]:'forum'};
  const liste=[...guild.channels.cache.values()].filter(c=>T[c.type]).sort((a,b)=>a.rawPosition-b.rawPosition).map(c=>({nom:c.name,type:T[c.type],ecritTous:c.permissionsFor(ev).has(P.SendMessages),rejoindreTous:c.permissionsFor(ev).has(P.Connect)}));
  await writeFile('salons-liste.json.tmp',JSON.stringify(liste,null,1));await rename('salons-liste.json.tmp','salons-liste.json');
  log('Terminé ('+liste.length+' salons)');
}
