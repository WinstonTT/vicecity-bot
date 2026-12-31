import {Client,GatewayIntentBits,ActionRowBuilder,StringSelectMenuBuilder,EmbedBuilder,Events,MessageFlags} from 'discord.js';
import {fork} from 'node:child_process';
import {watchFile} from 'node:fs';
import {demarrerNiveaux} from './niveaux.mjs';
import {demarrerTickets} from './tickets.mjs';
import {demarrerGiveaways} from './giveaways.mjs';
import {demarrerCompteurs} from './compteurs.mjs';
import {demarrerSecurite} from './securite.mjs';
import {demarrerFeeds} from './feeds.mjs';
import {demarrerReglement} from './reglement.mjs';
import {demarrerLogs} from './logs.mjs';
import {demarrerSalons} from './salons.mjs';
import {demarrerRecap} from './recap.mjs';
import {demarrerAccueil} from './accueil.mjs';
import {demarrerQuiz} from './quiz.mjs';
import {demarrerBump} from './bump.mjs';
import {demarrerUpdater} from './updater.mjs';
import {demarrerRoles} from './roles.mjs';
import {demarrerEmojis} from './emojis.mjs';
import {demarrerEmojisMaj} from './emojis-maj.mjs';
import {demarrerQG} from './qg.mjs';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));

const GUILD='1570512081743249588';
const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),...a);

// ---------- Étape 1 : panneau de choix des rôles ----------
const GROUPES={
  plateformes:{titre:'🎮 Plateforme',aide:'Où joues-tu à GTA 6 ?',unique:false,roles:[['PS5','🎮'],['Xbox','🟢'],['PC','🖥️']]},
  pings:{titre:'🔔 Notifications',aide:'Ce que tu veux recevoir en ping',unique:false,roles:[['Ping Actus','📰'],['Ping Événements','📅'],['Ping Giveaways','🎁']]},
  spoilers:{titre:'🚨 Niveau de spoilers',aide:'Un seul choix possible',unique:true,roles:[['Spoilers OK','🚨'],['Sans spoilers','🙈']]}
};
const findRole=(guild,name)=>guild.roles.cache.find(r=>norm(r.name)===norm(name));

function panneauRoles(guild){
  const embed=new EmbedBuilder()
    .setColor(0xff4fd8)
    .setTitle('🌴 Choisis tes rôles')
    .setDescription('Utilise les menus ci-dessous. Tu peux changer ou retirer tes choix quand tu veux.\n\n📰 **Ping Actus** : coche-le pour être prévenu dès qu’une actu officielle est publiée (sinon, aucune notification).\n📅 **Ping Événements** · 🎁 **Ping Giveaways** : pareil pour les événements et les concours.');
  const rows=[];
  for(const [id,g] of Object.entries(GROUPES)){
    const options=g.roles.filter(([n])=>findRole(guild,n)).map(([n,e])=>({label:n,value:n,emoji:e}));
    if(!options.length){log('Aucun rôle trouvé pour',id);continue}
    rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId('roles:'+id).setPlaceholder(g.titre+' · '+g.aide)
      .setMinValues(0).setMaxValues(g.unique?1:options.length).addOptions(options)));
  }
  return {embeds:[embed],components:rows,allowedMentions:{parse:[]}};
}
async function installerPanneau(guild){
  const channel=guild.channels.cache.find(c=>c.isTextBased()&&norm(c.name).includes('choisis-tes-r'));
  if(!channel){log('Salon choisis-tes-rôles introuvable');return}
  const file='panneau-roles.json';
  let id=null;try{id=JSON.parse(await readFile(file,'utf8')).id}catch{}
  const body=panneauRoles(guild);
  let msg=null;
  if(id){try{msg=await channel.messages.edit(id,body)}catch{msg=null}}
  if(!msg)msg=await channel.send(body);
  await writeFile(file+'.tmp',JSON.stringify({id:msg.id}));await rename(file+'.tmp',file);
  log('Panneau des rôles à jour dans #'+channel.name);
}
async function choixRoles(i){
  const g=GROUPES[i.customId.slice(6)];if(!g)return;
  await i.guild.roles.fetch();
  const choisis=new Set(i.values),aAjouter=[],aRetirer=[];
  for(const [nom] of g.roles){
    const role=findRole(i.guild,nom);if(!role)continue;
    const a=i.member.roles.cache.has(role.id);
    if(choisis.has(nom)&&!a)aAjouter.push(role);
    if(!choisis.has(nom)&&a)aRetirer.push(role);
  }
  try{
    if(aAjouter.length)await i.member.roles.add(aAjouter);
    if(aRetirer.length)await i.member.roles.remove(aRetirer);
    await i.reply({content:'✅ Rôles mis à jour.',flags:MessageFlags.Ephemeral});
  }catch(e){
    log('Erreur rôles :',e.message);
    await i.reply({content:'❌ Je n’ai pas pu modifier tes rôles. Préviens le staff.',flags:MessageFlags.Ephemeral});
  }
}

// ---------- Démarrage ----------
if(!process.env.DISCORD_TOKEN){console.error('Configure DISCORD_TOKEN dans le fichier .env.');process.exit(1)}
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMessages,GatewayIntentBits.GuildModeration,GatewayIntentBits.GuildInvites,GatewayIntentBits.GuildMembers]});
client.once(Events.ClientReady,async c=>{
  log('Connecté en tant que',c.user.tag);
  const guild=await c.guilds.fetch(GUILD);
  await guild.channels.fetch();await guild.roles.fetch();
  for(const g of Object.values(GROUPES))for(const [n] of g.roles)if(!findRole(guild,n))log('Rôle introuvable :',n);
  try{await installerPanneau(guild)}catch(e){console.error('Panneau des rôles :',e.message)}
  try{await demarrerNiveaux(client,guild)}catch(e){console.error('Niveaux :',e.message)}
  try{await demarrerTickets(client,guild)}catch(e){console.error('Tickets :',e.message)}
  try{await demarrerGiveaways(client,guild)}catch(e){console.error('Giveaways :',e.message)}
  try{await demarrerCompteurs(client,guild)}catch(e){console.error('Compteurs :',e.message)}
  try{await demarrerSecurite(client,guild)}catch(e){console.error('Sécurité :',e.message)}
  try{await demarrerFeeds(client,guild)}catch(e){console.error('Actus :',e.message)}
  try{await demarrerReglement(client,guild)}catch(e){console.error('Règlement :',e.message)}
  try{await demarrerLogs(client,guild)}catch(e){console.error('Logs :',e.message)}
  try{await demarrerSalons(client,guild)}catch(e){console.error('Salons :',e.message)}
  try{await demarrerRecap(client,guild)}catch(e){console.error('Récap :',e.message)}
  try{await demarrerAccueil(client,guild)}catch(e){console.error('Accueil :',e.message)}
  try{await demarrerQuiz(client,guild)}catch(e){console.error('Quiz :',e.message)}
  try{await demarrerBump(client,guild)}catch(e){console.error('Bump :',e.message)}
  try{await demarrerEmojis(client,guild)}catch(e){console.error('Emojis :',e.message)}
  try{await demarrerEmojisMaj(client,guild)}catch(e){console.error('Emojis (messages) :',e.message)}
  try{await demarrerRoles(client,guild)}catch(e){console.error('Rôles :',e.message)}
  try{await demarrerQG(client)}catch(e){console.error('QG :',e.message)}
  try{await demarrerUpdater()}catch(e){console.error('MAJ :',e.message)}
});
client.on(Events.InteractionCreate,async i=>{
  try{
    if(i.guildId!==GUILD)return;
    if(i.isStringSelectMenu()&&i.customId.startsWith('roles:'))await choixRoles(i);
  }catch(e){console.error('Interaction :',e.message)}
});
client.on(Events.Error,e=>console.error('Discord :',e.message));
// Garde-fou : si la connexion à Discord tombe (jeton perdu, session invalidée…), on quitte pour que le lanceur relance le bot.
client.on('invalidated',()=>{log('Session invalidée, redémarrage…');process.exit(1)});
let horsLigne=0;
setInterval(()=>{if(client.isReady()&&client.token){horsLigne=0;return}if(++horsLigne>=3){log('Connexion à Discord perdue depuis 3 min, redémarrage…');process.exit(1)}},60000);
await client.login(process.env.DISCORD_TOKEN);

// ---------- Calendrier des sorties (module existant) ----------
function lancerCalendrier(){
  const p=fork('bot.mjs',{env:process.env});
  p.on('exit',()=>setTimeout(lancerCalendrier,30000));
}
lancerCalendrier();

// Redémarrage automatique quand un fichier du bot est mis à jour (Demarrer.cmd relance le bot)
for(const f of ['principal.mjs','niveaux.mjs','tickets.mjs','giveaways.mjs','compteurs.mjs','securite.mjs','feeds.mjs','reglement.mjs','logs.mjs','salons.mjs','recap.mjs','accueil.mjs','quiz.mjs','bump.mjs','updater.mjs','roles.mjs','emojis.mjs','emojis-maj.mjs','qg.mjs','config.json'])watchFile(f,{interval:5000},(cur,prev)=>{if(cur.mtimeMs&&cur.mtimeMs!==prev.mtimeMs){log('Mise à jour détectée, redémarrage…');process.exit(0)}});
