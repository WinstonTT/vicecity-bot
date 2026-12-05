import {EmbedBuilder,ChannelType,Events,AuditLogEvent} from 'discord.js';

const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[logs]',...a);

export async function demarrerLogs(client,guild){
  const salon=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).includes('logs'));
  if(!salon){log('Salon logs introuvable : journal désactivé.');return}
  const envoyer=async(titre,desc,couleur)=>{
    try{await salon.send({embeds:[new EmbedBuilder().setColor(couleur).setTitle(titre).setDescription(desc).setTimestamp()],allowedMentions:{parse:[]}})}
    catch(e){console.error('Logs :',e.message)}
  };
  const auteur=async(type,cibleId)=>{
    try{await new Promise(r=>setTimeout(r,1500));
      const l=await guild.fetchAuditLogs({type,limit:5});
      const e=l.entries.find(x=>x.targetId===cibleId&&Date.now()-x.createdTimestamp<15000);
      return e?.executor?'<@'+e.executor.id+'>':'inconnu'}catch{return 'inconnu'}
  };
  client.on(Events.GuildBanAdd,async b=>{if(b.guild.id!==guild.id)return;
    envoyer('🔨 Membre banni','**'+b.user.tag+'** (<@'+b.user.id+'>)\nPar : '+await auteur(AuditLogEvent.MemberBanAdd,b.user.id)+'\nRaison : '+(b.reason||'—'),0xe74c3c)});
  client.on(Events.GuildBanRemove,async b=>{if(b.guild.id!==guild.id)return;
    envoyer('♻️ Membre débanni','**'+b.user.tag+'**\nPar : '+await auteur(AuditLogEvent.MemberBanRemove,b.user.id),0x2ecc71)});
  client.on(Events.ChannelCreate,async c=>{if(c.guildId!==guild.id||c.isThread?.())return;
    envoyer('➕ Salon créé','<#'+c.id+'> ('+c.name+')\nPar : '+await auteur(AuditLogEvent.ChannelCreate,c.id),0x3498db)});
  client.on(Events.ChannelDelete,async c=>{if(c.guildId!==guild.id||c.isThread?.())return;
    envoyer('🗑️ Salon supprimé','**'+c.name+'**\nPar : '+await auteur(AuditLogEvent.ChannelDelete,c.id),0xe67e22)});
  client.on(Events.GuildRoleCreate,async r=>{if(r.guild.id!==guild.id)return;
    envoyer('➕ Rôle créé','**'+r.name+'**\nPar : '+await auteur(AuditLogEvent.RoleCreate,r.id),0x3498db)});
  client.on(Events.GuildRoleDelete,async r=>{if(r.guild.id!==guild.id)return;
    envoyer('🗑️ Rôle supprimé','**'+r.name+'**\nPar : '+await auteur(AuditLogEvent.RoleDelete,r.id),0xe67e22)});
  log('Journal actif dans #'+salon.name);
}
