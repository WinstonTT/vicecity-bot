import {EmbedBuilder,ChannelType,Events} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

// Message d'accueil privé envoyé une seule fois à chaque nouveau membre (si ses MP sont ouverts).
const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[accueil]',...a);
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}

export async function demarrerAccueil(client,guild){
  const db=await lire('accueil.json',{envoyes:[]});
  const deja=new Set(db.envoyes);
  const salon=mot=>guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).includes(mot));
  const lien=(mot,secours)=>{const c=salon(mot);return c?'<#'+c.id+'>':secours};
  client.on(Events.GuildMemberAdd,async m=>{
    if(m.guild.id!==guild.id||m.user.bot||deja.has(m.id))return;
    try{
      const e=new EmbedBuilder().setColor(0xff4fd8)
        .setTitle('🌴 Bienvenue sur GTA 6 Vice City FR, '+(m.displayName||m.user.username)+' !')
        .setDescription('Content de t’avoir parmi nous ! Pour bien démarrer :')
        .addFields(
          {name:'1️⃣ Lis le règlement',value:lien('reglement','le règlement')+' — clique sur le bouton pour accepter.'},
          {name:'2️⃣ Choisis tes rôles',value:lien('choisis-tes-r','choisis-tes-rôles')+' — ta plateforme (PS5 / Xbox / PC) et les pings que tu veux recevoir.'},
          {name:'3️⃣ Présente-toi',value:lien('presentations','présentations')+' — et trouve des joueurs dans '+lien('recherche-de-joueurs','recherche-de-joueurs')+'.'},
          {name:'🎁 Giveaway en cours',value:'Participe depuis '+lien('giveaways','giveaways')+' (bouton de participation). Chaque ami que tu invites et qui reste sur le serveur te donne **+1 chance** (max 5).'},
          {name:'🧠 Quiz hebdo',value:'Chaque samedi, un quiz GTA dans '+lien('evenements','événements')+' — réponds et grimpe au classement !'},
          {name:'🆘 Un souci ?',value:'Ouvre un ticket dans '+lien('contact-staff','contact-staff')+'.'})
        .setFooter({text:'Message automatique · tu peux ignorer ce message'});
      await m.send({embeds:[e]});
      deja.add(m.id);db.envoyes=[...deja].slice(-5000);await ecrire('accueil.json',db);
      log('Accueil envoyé à',m.user.tag);
    }catch(err){
      // MP fermés : on ne retente pas.
      deja.add(m.id);db.envoyes=[...deja].slice(-5000);await ecrire('accueil.json',db).catch(()=>{});
      log('MP impossible pour',m.user.tag,'—',err.code||err.message);
    }
  });
  log('Message d’accueil actif.');
}
