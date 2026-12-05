import {EmbedBuilder,ChannelType,Events} from 'discord.js';
import {readFile,writeFile,rename,unlink,access} from 'node:fs/promises';

// Récap hebdomadaire réservé au staff : arrivées, départs, rétention, sources d'invitation.
// Envoyé chaque dimanche à 20h (heure du PC) dans le salon logs-staff. Fichier "recap-maintenant.txt" = envoi immédiat.
const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[récap]',...a);
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}
const J=86400e3,GARDER=120*J;

export async function demarrerRecap(client,guild){
  let db=await lire('recap.json',{arrivees:[],departs:[],dernier:0,total:{}});
  db.arrivees??=[];db.departs??=[];db.total??={};
  const sauver=async()=>{const lim=Date.now()-GARDER;db.arrivees=db.arrivees.filter(a=>a.t>lim);db.departs=db.departs.filter(a=>a.t>lim);await ecrire('recap.json',db)};

  // ----- Suivi des invitations (indépendant des giveaways) -----
  let cache=new Map();
  const charger=async()=>{try{const l=await guild.invites.fetch();cache=new Map(l.map(i=>[i.code,i.uses??0]));return l}catch(e){log('Invitations :',e.message);return null}};
  await charger();
  client.on(Events.InviteCreate,i=>{if(i.guild?.id===guild.id)cache.set(i.code,i.uses??0)});
  client.on(Events.GuildMemberAdd,async m=>{
    if(m.guild.id!==guild.id||m.user.bot)return;
    try{
      const avant=cache;const l=await charger();let code=null,par=null;
      if(l)for(const i of l.values())if((i.uses??0)>(avant.get(i.code)??0)){code=i.code;par=i.inviter?.id??null;break}
      db.arrivees.push({t:Date.now(),id:m.id,code,par});await sauver();
    }catch(e){console.error('Récap arrivée :',e.message)}
  });
  client.on(Events.GuildMemberRemove,async m=>{
    if(m.guild.id!==guild.id||m.user?.bot)return;
    try{db.departs.push({t:Date.now(),id:m.id});await sauver()}catch(e){console.error('Récap départ :',e.message)}
  });

  // ----- Construction du récap -----
  const salon=()=>guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).includes('logs'));
  async function envoyer(){
    const ch=salon();if(!ch){log('Salon logs introuvable.');return false}
    const now=Date.now(),s=now-7*J,sp=now-14*J;
    await guild.members.fetch().catch(()=>{});
    const presents=id=>guild.members.cache.has(id);
    const sem=db.arrivees.filter(a=>a.t>=s),prec=db.arrivees.filter(a=>a.t>=sp&&a.t<s);
    const dep=db.departs.filter(d=>d.t>=s).length,depPrec=db.departs.filter(d=>d.t>=sp&&d.t<s).length;
    const gardes=sem.filter(a=>presents(a.id)).length;
    const cohorte=db.arrivees.filter(a=>a.t>=now-14*J&&a.t<now-7*J);
    const reten=cohorte.length?Math.round(100*cohorte.filter(a=>presents(a.id)).length/cohorte.length):null;
    const fl=(n,p)=>n===p?'=':(n>p?'▲ +':'▼ ')+(n-p);
    const total=guild.memberCount;
    const prevTotal=db.total.n;db.total={n:total,t:now};
    // sources
    const src=new Map();
    for(const a of sem){const k=a.par?'<@'+a.par+'>':(a.code?'`'+a.code+'`':'Inconnu / découverte');src.set(k,(src.get(k)??0)+1)}
    const top=[...src.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([k,n])=>'• '+k+' — **'+n+'**').join('\n')||'—';
    const net=sem.length-dep;
    const e=new EmbedBuilder().setColor(0xff4fd8).setTitle('📊 Récap de la semaine — Vice City FR')
      .setDescription('Du <t:'+Math.floor(s/1000)+':D> au <t:'+Math.floor(now/1000)+':D>')
      .addFields(
        {name:'👥 Membres',value:'**'+total+'**'+(prevTotal!==undefined?'  ('+fl(total,prevTotal)+' depuis le dernier récap)':''),inline:false},
        {name:'➕ Arrivées',value:'**'+sem.length+'**  ('+fl(sem.length,prec.length)+' vs semaine d’avant)',inline:true},
        {name:'➖ Départs',value:'**'+dep+'**  ('+fl(dep,depPrec)+')',inline:true},
        {name:'📈 Solde net',value:'**'+(net>=0?'+':'')+net+'**',inline:true},
        {name:'🔒 Rétention',value:(sem.length?'**'+gardes+'/'+sem.length+'** des nouveaux de cette semaine sont toujours là':'Aucune arrivée suivie cette semaine')+(reten!==null?'\nNouveaux d’il y a 7–14 jours : **'+reten+'%** encore présents':''),inline:false},
        {name:'🔗 D’où viennent les nouveaux',value:top,inline:false})
      .setFooter({text:'Visible du staff uniquement · prochain récap dimanche 20h'}).setTimestamp();
    await ch.send({embeds:[e],allowedMentions:{parse:[]}});
    db.dernier=now;await sauver();log('Récap envoyé dans #'+ch.name);return true;
  }

  // ----- Planification : dimanche 20h, ou rattrapage si le PC était éteint -----
  async function verifier(){
    try{
      let force=false;try{await access('recap-maintenant.txt');force=true}catch{}
      if(force){await unlink('recap-maintenant.txt').catch(()=>{});await envoyer();return}
      const d=new Date(),since=Date.now()-db.dernier;
      if(!db.dernier){db.dernier=Date.now();await sauver();return}   // premier lancement : on démarre le compteur
      const dim20=d.getDay()===0&&d.getHours()>=20;
      if((dim20&&since>=6*J)||since>=8*J)await envoyer();
    }catch(e){console.error('Récap :',e.message)}
  }
  setInterval(verifier,10*60*1000);verifier();
  log('Récap hebdo actif (dimanche 20h).');
}
