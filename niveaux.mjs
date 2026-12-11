import {EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,Events,MessageFlags,ChannelType,PermissionFlagsBits} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[niveaux]',...a);
const mois=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit'}).format(new Date());
const moisPrecedent=()=>{const [a,m]=mois().split('-').map(Number);return m===1?(a-1)+'-12':a+'-'+String(m-1).padStart(2,'0')};

const CONFIG_DEFAUT={
  actif:false,
  recompenses:[[5,'Membre actif'],[15,'Vétéran'],[30,'Légende'],[50,'Icône de Vice City']],
  salonsIgnores:['bump','logs','commandes-admin','moderator-only','moderation','suggestions-staff']
};
let conf={...CONFIG_DEFAUT},data={users:{},meta:{}},sale=false;

const besoin=l=>5*l*l+50*l+100;
export function niveauDe(xp){let l=0;while(xp>=besoin(l)){xp-=besoin(l);l++}return {niveau:l,reste:xp,pour:besoin(l)}}
const classement=(cle)=>Object.entries(data.users)
  .map(([id,u])=>[id,cle?(u.mois?.[cle]??0):u.xp]).filter(([,x])=>x>0).sort((a,b)=>b[1]-a[1]);

async function lire(f,defaut){try{return JSON.parse(await readFile(f,'utf8'))}catch{return defaut}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}
async function sauver(){if(!sale)return;sale=false;try{await ecrire('niveaux.json',data)}catch(e){sale=true;console.error('Sauvegarde niveaux :',e.message)}}

const salon=(guild,mot,sauf)=>guild.channels.cache.find(c=>c.isTextBased()&&norm(c.name).includes(mot)&&!(sauf&&norm(c.name).includes(sauf)));
const barre=(r,p)=>{const n=Math.round(10*r/p);return '█'.repeat(n)+'░'.repeat(10-n)};

async function annoncer(guild,membre,niveau){
  const c=salon(guild,'niveaux','nouveaux');if(!c)return;
  await c.send({content:`GG <@${membre.id}> ! Tu viens d’atteindre le niveau **${niveau}** à Vice City ! 🌴`,allowedMentions:{users:[membre.id]}}).catch(e=>log('Annonce :',e.message));
}
async function recompenses(guild,membre,niveau){
  const ajouter=[];
  for(const [seuil,nom] of conf.recompenses){
    if(niveau<seuil)continue;
    const r=guild.roles.cache.find(x=>norm(x.name)===norm(nom));
    if(r&&!membre.roles.cache.has(r.id))ajouter.push(r);
  }
  if(ajouter.length)await membre.roles.add(ajouter).catch(e=>log('Rôle récompense :',e.message));
}

function carteRang(userId,pseudo){
  const u=data.users[userId];
  const xp=u?.xp??0,{niveau,reste,pour}=niveauDe(xp);
  const pos=classement().findIndex(([id])=>id===userId)+1;
  return new EmbedBuilder().setColor(0x00e5ff).setTitle('📊 Rang de '+pseudo)
    .setDescription(`**Niveau ${niveau}**\n${barre(reste,pour)} ${reste} / ${pour} XP\n\n🏆 Position : ${pos?'#'+pos:'non classé'}\n💬 Messages comptés : ${u?.msgs??0}`);
}
function texteTop(liste,n){
  if(!liste.length)return 'Personne pour l’instant.';
  const medailles=['🥇','🥈','🥉'];
  return liste.slice(0,n).map(([id,x],i)=>`${medailles[i]??'`'+(i+1)+'.`'} <@${id}> — niveau ${niveauDe(data.users[id].xp).niveau} · ${x} XP`).join('\n');
}

async function installerPanneau(guild){
  const c=salon(guild,'niveaux','nouveaux');if(!c)return;
  const body={embeds:[new EmbedBuilder().setColor(0xff4fd8).setTitle('📈 Niveaux de Vice City')
      .setDescription('Discute pour gagner de l’XP et monter de niveau.\nUtilise les boutons pour voir ta progression.')],
    components:[new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('niv:rang').setLabel('Mon rang').setEmoji('📊').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('niv:top').setLabel('Top 10').setEmoji('🏆').setStyle(ButtonStyle.Secondary))],
    allowedMentions:{parse:[]}};
  const f='niveaux-panneau.json',{id}=await lire(f,{});
  let m=null;if(id){try{m=await c.messages.edit(id,body)}catch{m=null}}
  if(!m)m=await c.send(body);
  await ecrire(f,{id:m.id});
}
async function majClassement(guild){
  const c=salon(guild,'classement');if(!c)return;
  const body={embeds:[new EmbedBuilder().setColor(0xffc400).setTitle('🏆 Classement des niveaux')
      .setDescription(texteTop(classement(),20)).setFooter({text:'Mis à jour automatiquement'})],allowedMentions:{parse:[]}};
  const f='classement-message.json',{id}=await lire(f,{});
  let m=null;if(id){try{m=await c.messages.edit(id,body)}catch{m=null}}
  if(!m)m=await c.send(body);
  await ecrire(f,{id:m.id});
}
async function rapportMensuel(guild){
  const prec=moisPrecedent();
  if(data.meta.rapport===prec||data.meta.rapport>prec)return;
  const liste=classement(prec);
  data.meta.rapport=prec;sale=true;
  if(!liste.length)return;
  const c=salon(guild,'classement');if(!c)return;
  await c.send({embeds:[new EmbedBuilder().setColor(0xff4fd8).setTitle('🌴 Top 30 des membres les plus actifs · '+prec)
    .setDescription(texteTop(liste,30)+'\n\nMerci à tous pour votre énergie, vous faites vivre Vice City ! 💜')],allowedMentions:{parse:[]}}).catch(e=>log('Rapport :',e.message));
}


// ----- Niveaux de l'équipe (modération, création, helpers…) dans un salon à part, visible du staff uniquement -----
const MOTS_STAFF=['admin','moderat','modo','helper','createur','creation','creator','staff','fondateur','owner'];
const roleStaff=r=>MOTS_STAFF.some(k=>norm(r.name).includes(k));
async function majClassementStaff(client,guild){
  await guild.roles.fetch();
  const roles=[...guild.roles.cache.values()].filter(r=>r.id!==guild.id&&!r.managed&&roleStaff(r)).sort((a,b)=>b.position-a.position);
  if(!roles.length)return;
  const ids=new Set(roles.map(r=>r.id));
  const membres=await guild.members.fetch();
  const equipe=[...membres.values()].filter(m=>!m.user.bot&&m.roles.cache.some(r=>ids.has(r.id)));
  const P=PermissionFlagsBits;
  let c=guild.channels.cache.find(x=>x.type===ChannelType.GuildText&&norm(x.name).includes('niveaux-staff'));
  if(!c){
    const cat=guild.channels.cache.find(x=>x.type===ChannelType.GuildCategory&&norm(x.name).includes('staff'));
    c=await guild.channels.create({name:'🛡｜niveaux-staff',type:ChannelType.GuildText,parent:cat?.id,
      topic:'Niveaux des membres de l’équipe : modération, création, helpers… Visible du staff uniquement.',
      permissionOverwrites:[{id:guild.roles.everyone.id,deny:[P.ViewChannel]},
        {id:client.user.id,allow:[P.ViewChannel,P.SendMessages,P.EmbedLinks,P.ReadMessageHistory]},
        ...roles.map(r=>({id:r.id,allow:[P.ViewChannel,P.ReadMessageHistory]}))],
      reason:'Niveaux du staff'});
    log('Salon créé : #'+c.name);
  }
  const lignes=equipe.map(m=>{
    const xp=data.users[m.id]?.xp??0,{niveau}=niveauDe(xp);
    const role=roles.find(r=>m.roles.cache.has(r.id));
    return {id:m.id,xp,niveau,role:role?.name??''};
  }).sort((a,b)=>b.xp-a.xp);
  const medailles=['🥇','🥈','🥉'];
  const txt=lignes.length?lignes.slice(0,40).map((l,i)=>`${medailles[i]??'`'+(i+1)+'.`'} <@${l.id}> · ${l.role} — niveau **${l.niveau}** · ${l.xp} XP`).join('\n'):'Personne dans l’équipe pour l’instant.';
  const titre='🛡️ Niveaux de l’équipe';
  const body={embeds:[new EmbedBuilder().setColor(0x5865f2).setTitle(titre).setDescription(txt).setFooter({text:'Mis à jour automatiquement'})],allowedMentions:{parse:[]}};
  const f='niveaux-staff-message.json';let {id}=await lire(f,{});
  let m=null;if(id){try{m=await c.messages.edit(id,body)}catch{m=null}}
  if(!m){
    const anciens=await c.messages.fetch({limit:20}).catch(()=>null);
    const ex=anciens?.find(x=>x.author.id===client.user.id&&x.embeds[0]?.title===titre);
    m=ex?await ex.edit(body):await c.send(body);
  }
  if(m.id!==id)await ecrire(f,{id:m.id});
}

export async function demarrerNiveaux(client,guild){
  conf={...CONFIG_DEFAUT,...await lire('config.json',{}).then(x=>x.niveaux??{})};
  const brut=await lire('config.json',null);
  if(!brut){await ecrire('config.json',{niveaux:CONFIG_DEFAUT})}
  data=await lire('niveaux.json',{users:{},meta:{}});data.users??={};data.meta??={};
  log('XP suivi pour',Object.keys(data.users).length,'membres ·',conf.actif?'ACTIF (annonces, rôles, panneau)':'mode silencieux');

  client.on(Events.MessageCreate,async m=>{
    try{
      if(m.author.bot||!m.guild||m.guildId!==guild.id||m.system)return;
      const nom=norm(m.channel.name??'');
      if(conf.salonsIgnores.some(x=>nom.includes(x)))return;
      const u=data.users[m.author.id]??={xp:0,msgs:0,last:0,mois:{}};
      const t=Date.now();if(t-u.last<60000)return;
      u.last=t;const gain=15+Math.floor(Math.random()*11),avant=niveauDe(u.xp).niveau;
      u.xp+=gain;u.msgs++;u.mois[mois()]=(u.mois[mois()]??0)+gain;sale=true;
      const apres=niveauDe(u.xp).niveau;
      if(apres>avant&&conf.actif){
        const membre=m.member??await guild.members.fetch(m.author.id);
        await annoncer(guild,membre,apres);await recompenses(guild,membre,apres);
      }
    }catch(e){console.error('XP :',e.message)}
  });
  client.on(Events.InteractionCreate,async i=>{
    try{
      if(!i.isButton()||i.guildId!==guild.id)return;
      if(i.customId==='niv:rang')await i.reply({embeds:[carteRang(i.user.id,i.member?.displayName??i.user.username)],flags:MessageFlags.Ephemeral});
      if(i.customId==='niv:top')await i.reply({embeds:[new EmbedBuilder().setColor(0xffc400).setTitle('🏆 Top 10').setDescription(texteTop(classement(),10))],flags:MessageFlags.Ephemeral,allowedMentions:{parse:[]}});
    }catch(e){console.error('Bouton niveaux :',e.message)}
  });
  setInterval(sauver,30000);
  if(conf.actif){
    const tache=async()=>{try{await majClassement(guild);await rapportMensuel(guild)}catch(e){console.error('Classement :',e.message)}try{await majClassementStaff(client,guild)}catch(e){console.error('Classement staff :',e.message)}};
    for(const [mot,sauf] of [['niveaux','nouveaux'],['classement',null]]){
      const c=salon(guild,mot,sauf);if(!c)continue;
      await c.permissionOverwrites.edit(client.user.id,{ViewChannel:true,SendMessages:true,EmbedLinks:true,ReadMessageHistory:true}).catch(e=>log('Droits #'+c.name+' :',e.message));
    }
    try{await installerPanneau(guild)}catch(e){console.error('Panneau niveaux :',e.message)}
    await tache();setInterval(tache,10*60000);
  }
}
