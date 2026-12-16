import {ChannelType,EmbedBuilder,Events} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

// Protection contre les comptes jetables / doubles comptes (limites : Discord ne relie jamais deux comptes entre eux)
const AGE_MIN_JOURS=90;           // compte plus récent que ça : expulsé à l'arrivée
const SUSPECT_JOURS=180;          // compte plus récent que ça + avatar par défaut : alerte staff
const MEMOIRE_JOURS=60;           // durée de conservation des départs / bannissements pour repérer les retours
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[sécurité]',...a);
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}

export async function demarrerSecurite(client,guild){
  // d : {id:{nom,t,type}} anciens membres (départ ou bannissement) ; ok : identifiants de comptes autorisés malgré leur âge
  const e=await lire('securite.json',{d:{},ok:[]});
  const nettoyer=()=>{const lim=Date.now()-MEMOIRE_JOURS*864e5;for(const [k,v] of Object.entries(e.d))if(v.t<lim)delete e.d[k]};
  const sauver=()=>{nettoyer();return ecrire('securite.json',e).catch(x=>console.error('Sécurité :',x.message))};
  const salonLogs=()=>{const t=guild.channels.cache.filter(c=>c.type===ChannelType.GuildText);return t.find(c=>/logs$/.test(c.name.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()))??t.find(c=>c.name.toLowerCase().includes('logs'))};
  const journal=(titre,desc,couleur)=>salonLogs()?.send({embeds:[new EmbedBuilder().setColor(couleur).setTitle(titre).setDescription(desc).setTimestamp()],allowedMentions:{parse:[]}}).catch(x=>console.error('Logs sécurité :',x.message));
  const jours=u=>Math.floor((Date.now()-u.createdTimestamp)/864e5);

  client.on(Events.GuildMemberAdd,async m=>{
    try{
      if(m.guild.id!==guild.id||m.user.bot)return;
      const age=jours(m.user);const nom=m.user.username;
      // 1) compte trop récent : expulsion (sauf autorisation manuelle)
      if(age<AGE_MIN_JOURS&&!e.ok.includes(m.id)){
        await m.send('👋 Bienvenue ! Pour limiter les faux comptes, **'+guild.name+'** n’accepte que les comptes Discord de plus de **'+AGE_MIN_JOURS+' jours** (le tien en a '+age+'). Tu pourras revenir quand il aura cet âge (environ 3 mois). À bientôt !').catch(()=>{});
        await m.kick('Compte de moins de '+AGE_MIN_JOURS+' jours (protection anti-doubles comptes)').then(()=>{
          log('Expulsé (compte trop récent) :',m.user.tag,age+' j');
          journal('🛡️ Compte trop récent expulsé','**'+m.user.tag+'** (`'+m.id+'`)\nÂge du compte : **'+age+' jour'+(age>1?'s':'')+'** (minimum '+AGE_MIN_JOURS+').\nPour l’autoriser malgré tout, ajoute son identifiant dans `ok` du fichier `securite.json`.',0xe74c3c);
        }).catch(x=>{console.error('Expulsion impossible :',x.message);journal('⚠️ Expulsion impossible','**'+m.user.tag+'** (<@'+m.id+'>) : compte de '+age+' j, mais je n’ai pas pu l’expulser ('+x.message+'). Vérifie que mon rôle est au-dessus des siens.',0xe67e22)});
        return;
      }
      // 2) signaux à vérifier par le staff
      const raisons=[];
      const avant=e.d[m.id];
      if(avant)raisons.push('🔁 **Ce compte est déjà venu** puis '+(avant.type==='ban'?'a été banni':'est parti')+' (<t:'+Math.floor(avant.t/1000)+':R>).');
      const n=norm(nom);
      if(n.length>=4)for(const [id,v] of Object.entries(e.d))if(id!==m.id&&norm(v.nom)===n)raisons.push('👥 **Même pseudo** que **'+v.nom+'** ('+(v.type==='ban'?'banni':'parti')+' <t:'+Math.floor(v.t/1000)+':R>) : possible double compte.');
      if(!m.user.avatar&&age<SUSPECT_JOURS)raisons.push('🖼️ Avatar par défaut et compte de **'+age+' jours**.');
      if(raisons.length)journal('🕵️ Arrivée à vérifier','**'+m.user.tag+'** (<@'+m.id+'> · `'+m.id+'`)\n'+raisons.join('\n'),0xf39c12);
    }catch(x){console.error('Sécurité (arrivée) :',x.message)}
  });
  client.on(Events.GuildMemberRemove,async m=>{
    if(m.guild.id!==guild.id||m.user?.bot)return;
    const id=m.user?.id??m.id;if(!id)return;
    if(!e.d[id]||e.d[id].type!=='ban')e.d[id]={nom:m.user?.username??'?',t:Date.now(),type:'depart'};
    await sauver();
  });
  client.on(Events.GuildBanAdd,async b=>{
    if(b.guild.id!==guild.id)return;
    e.d[b.user.id]={nom:b.user.username,t:Date.now(),type:'ban'};
    await sauver();
  });
  log('Actif : âge minimum '+AGE_MIN_JOURS+' j, alertes retours / pseudos identiques / avatar par défaut.');
}
