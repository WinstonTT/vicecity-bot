import {EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,Events,MessageFlags,PermissionFlagsBits} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[tickets]',...a);
const TYPES={
  support:{emoji:'🆘',nom:'support',titre:'Support / question'},
  partenariat:{emoji:'🤝',nom:'partenariat',titre:'Partenariat'},
  signalement:{emoji:'🚨',nom:'signalement',titre:'Signalement'},
  candidature:{emoji:'🛡️',nom:'candidature',titre:'Candidature modérateur'}
};
const STAFF=['admin','moderateur','helper'];
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}

export async function demarrerTickets(client,guild){
  const salon=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).includes('contact-staff'));
  if(!salon){log('Salon contact-staff introuvable : tickets désactivés.');return}
  const rolesStaff=()=>guild.roles.cache.filter(r=>STAFF.some(s=>norm(r.name).includes(s))&&!r.managed);
  const estStaff=m=>m?.permissions?.has(PermissionFlagsBits.ManageMessages)||m?.roles?.cache?.some(r=>STAFF.some(s=>norm(r.name).includes(s)));
  let ouverts=await lire('tickets.json',{});

  const boutons=new ActionRowBuilder().addComponents(...Object.entries(TYPES).map(([k,t])=>
    new ButtonBuilder().setCustomId('tk:ouvrir:'+k).setLabel(t.titre).setEmoji(t.emoji).setStyle(k==='signalement'?ButtonStyle.Danger:k==='candidature'?ButtonStyle.Success:ButtonStyle.Primary)));
  const embed=new EmbedBuilder().setColor(0xff4fd8).setTitle('🎫 Contacter le staff')
    .setDescription('Une question, un souci, un signalement ou une proposition de partenariat ?\nClique sur le bouton qui correspond : un salon **privé** s’ouvre juste pour toi et l’équipe.\n\n🆘 **Support** · question ou problème\n🤝 **Partenariat** · proposer une collaboration\n🚨 **Signalement** · signaler un membre ou un message\n🛡️ **Candidature** · rejoindre l’équipe de modération (âge, disponibilités, expérience, motivation)');
  try{
    const p=await lire('tickets-panneau.json',{});
    let m=null;if(p.id)m=await salon.messages.fetch(p.id).catch(()=>null);
    if(m)await m.edit({embeds:[embed],components:[boutons]});else{m=await salon.send({embeds:[embed],components:[boutons]});await ecrire('tickets-panneau.json',{id:m.id})}
    log('Panneau à jour dans #'+salon.name);
  }catch(e){console.error('Panneau tickets :',e.message)}

  client.on(Events.InteractionCreate,async i=>{
    try{
      if(!i.isButton()||i.guildId!==guild.id||!i.customId.startsWith('tk:'))return;
      const [,action,type]=i.customId.split(':');
      if(action==='ouvrir'){
        const t=TYPES[type];if(!t)return;
        const deja=ouverts[i.user.id];
        if(deja){const th=await guild.channels.fetch(deja).catch(()=>null);
          if(th&&!th.archived)return void await i.reply({content:'Tu as déjà un ticket ouvert : <#'+deja+'>',flags:MessageFlags.Ephemeral});
          delete ouverts[i.user.id];}
        await i.deferReply({flags:MessageFlags.Ephemeral});
        const nom=(t.emoji+'｜'+t.nom+'-'+(i.member?.displayName??i.user.username)).replace(/[^\p{L}\p{N}\p{Emoji_Presentation}｜-]+/gu,'-').slice(0,90);
        const th=await salon.threads.create({name:nom,type:ChannelType.PrivateThread,invitable:false,autoArchiveDuration:10080,reason:'Ticket '+t.nom+' de '+i.user.tag});
        await th.members.add(i.user.id);
        const staff=[...rolesStaff().values()];
        const fermer=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('tk:fermer:'+i.user.id).setLabel('Fermer le ticket').setEmoji('🔒').setStyle(ButtonStyle.Secondary));
        await th.send({content:`<@${i.user.id}> ${staff.map(r=>'<@&'+r.id+'>').join(' ')}`,
          embeds:[new EmbedBuilder().setColor(0xffc400).setTitle(t.emoji+' '+t.titre).setDescription('Bienvenue <@'+i.user.id+'> ! Explique ta demande ici, l’équipe te répond dès que possible.\nQuand c’est réglé, clique sur **Fermer le ticket**.')],
          components:[fermer],allowedMentions:{users:[i.user.id],roles:staff.map(r=>r.id)}});
        ouverts[i.user.id]=th.id;await ecrire('tickets.json',ouverts);
        await i.editReply('Ton ticket est ouvert : <#'+th.id+'>');
        log('Ticket ouvert',t.nom,i.user.tag);
      }else if(action==='fermer'){
        if(i.user.id!==type&&!estStaff(i.member))return void await i.reply({content:'Seuls le créateur du ticket et le staff peuvent le fermer.',flags:MessageFlags.Ephemeral});
        await i.reply('🔒 Ticket fermé par <@'+i.user.id+'>. Merci et à bientôt sur Vice City ! 🌴');
        delete ouverts[type];await ecrire('tickets.json',ouverts);
        await i.channel.setLocked(true).catch(()=>{});
        await i.channel.setArchived(true).catch(e=>log('Archivage :',e.message));
      }
    }catch(e){
      console.error('Ticket :',e.message);
      try{const m={content:'Oups, le ticket n’a pas pu s’ouvrir ('+e.message+'). Écris directement à un modérateur.',flags:MessageFlags.Ephemeral};i.deferred||i.replied?await i.editReply(m.content):await i.reply(m)}catch{}
    }
  });
}
