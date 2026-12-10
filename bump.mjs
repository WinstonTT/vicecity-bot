import {EmbedBuilder,ChannelType,Events} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

// Rappels de /bump dans le salon #bump : DISBOARD toutes les 2 h, Discadia toutes les 24 h.
// Quand un bump réussi est détecté (message du bot DISBOARD / Discadia), le rappel suivant est reprogrammé ; sinon on relance à intervalle fixe.
const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[bump]',...a);
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}
const H=3600e3;
const SERVICES={
  disboard:{nom:'DISBOARD',delai:2*H,bot:/disboard/i},
  discadia:{nom:'Discadia',delai:24*H,bot:/discadia/i},
};

export async function demarrerBump(client,guild){
  const salon=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).endsWith('bump'));
  if(!salon){log('Salon #bump introuvable : module inactif.');return}
  const db=await lire('bump.json',{});
  for(const k of Object.keys(SERVICES))db[k]??={next:0,msg:null};
  const sauver=()=>ecrire('bump.json',db).catch(e=>console.error('Bump :',e.message));

  const effacer=async s=>{if(db[s].msg){await salon.messages.delete(db[s].msg).catch(()=>{});db[s].msg=null}};
  const rappel=async s=>{
    const S=SERVICES[s];
    await effacer(s);
    const m=await salon.send({embeds:[new EmbedBuilder().setColor(s==='disboard'?0x5865f2:0x2ecc71).setTitle('🚀 C\'est l\'heure du /bump '+S.nom+' !')
      .setDescription('Tape `/bump` et choisis la commande de **'+S.nom+'** pour faire remonter **'+guild.name+'**.\nPlus on bump, plus de nouveaux joueurs nous rejoignent !\n\nProchain rappel dans '+(S.delai/H)+' h.')],allowedMentions:{parse:[]}}).catch(e=>{console.error('Bump rappel :',e.message);return null});
    db[s].msg=m?.id??null;db[s].next=Date.now()+S.delai;await sauver();
    if(m)log('Rappel',S.nom,'envoyé.');
  };

  // Bump réussi détecté : on repousse le prochain rappel d'un intervalle complet
  client.on(Events.MessageCreate,async m=>{
    try{
      if(m.channelId!==salon.id||!m.author?.bot||m.author.id===client.user.id)return;
      const s=Object.keys(SERVICES).find(k=>SERVICES[k].bot.test(m.author.username));
      if(!s)return;
      const texte=[m.content,...m.embeds.flatMap(e=>[e.title,e.description])].filter(Boolean).join(' ');
      if(!/bump/i.test(texte)||/wait|attend|patiente|cooldown|already|d[ée]j[àa]|until|prochain/i.test(texte))return;
      await effacer(s);db[s].next=Date.now()+SERVICES[s].delai;await sauver();
      log('Bump',SERVICES[s].nom,'détecté : prochain rappel dans',SERVICES[s].delai/H,'h.');
    }catch(e){console.error('Bump détection :',e.message)}
  });

  const tick=async()=>{for(const s of Object.keys(SERVICES))if(Date.now()>=db[s].next)await rappel(s)};
  await tick();
  setInterval(()=>tick().catch(e=>console.error('Bump :',e.message)),60e3);
  log('Rappels actifs dans #'+salon.name+' (DISBOARD 2 h, Discadia 24 h).');
}
