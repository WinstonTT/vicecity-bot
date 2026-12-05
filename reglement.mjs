import {EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,Events,MessageFlags} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[règlement]',...a);
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}

export async function demarrerReglement(client,guild){
  const salon=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&(norm(c.name).includes('reglement')||norm(c.name).includes('regles')));
  if(!salon){log('Salon du règlement introuvable : bouton désactivé.');return}
  const role=()=>guild.roles.cache.find(r=>norm(r.name).startsWith('citoyen'));
  if(!role()){log('Rôle Citoyen(ne) introuvable : bouton désactivé.');return}
  const bouton=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('rg:accepter').setLabel('J’accepte le règlement').setEmoji('✅').setStyle(ButtonStyle.Success));
  const embed=new EmbedBuilder().setColor(0x2ecc71).setTitle('✅ Accès au serveur')
    .setDescription('Après avoir lu le règlement ci-dessus, clique sur le bouton pour obtenir le rôle **'+role().name+'** et accéder à tous les salons.');
  try{
    const p=await lire('reglement-panneau.json',{});
    let m=null;if(p.id)m=await salon.messages.fetch(p.id).catch(()=>null);
    if(m)await m.edit({embeds:[embed],components:[bouton]});else{m=await salon.send({embeds:[embed],components:[bouton]});await ecrire('reglement-panneau.json',{id:m.id})}
    log('Bouton à jour dans #'+salon.name);
  }catch(e){console.error('Règlement :',e.message)}
  client.on(Events.InteractionCreate,async i=>{
    try{
      if(!i.isButton()||i.guildId!==guild.id||i.customId!=='rg:accepter')return;
      const r=role();
      if(i.member.roles.cache.has(r.id))return void await i.reply({content:'Tu as déjà accès au serveur 🌴',flags:MessageFlags.Ephemeral});
      await i.member.roles.add(r,'Règlement accepté');
      await i.reply({content:'Bienvenue à Vice City ! Le rôle **'+r.name+'** t’a été attribué 🌴',flags:MessageFlags.Ephemeral});
      log('Rôle donné à',i.user.tag);
    }catch(e){console.error('Règlement bouton :',e.message);
      i.reply({content:'Une erreur est survenue, contacte le staff.',flags:MessageFlags.Ephemeral}).catch(()=>{})}
  });
}
