import {EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,ChannelType,Events,MessageFlags,PermissionFlagsBits,AttachmentBuilder} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[giveaways]',...a);
const STAFF=['admin','moderateur'];
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}

export function duree(txt){
  const m=norm(txt).match(/^(\d+)\s*(m|min|minutes?|h|heures?|j|jours?|d|s|sem|semaines?)$/);
  if(!m)return null;const n=+m[1],u=m[2];
  const ms=/^(m|min|minutes?)$/.test(u)?60e3:/^(h|heures?)$/.test(u)?3600e3:/^(j|jours?|d)$/.test(u)?86400e3:604800e3;
  return n*ms;
}
function finExacte(txt){
  const m=norm(txt).match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s+(\d{1,2})\s*[:h]\s*(\d{2})?)?$/);
  if(!m)return duree(txt);
  const t=new Date(+m[3],+m[2]-1,+m[1],+(m[4]??0),+(m[5]??0)).getTime();
  return t-Date.now();
}
const tirerP=(liste,poids,n)=>{
  const pool=liste.map(u=>[u,1+(poids[u]??0)]);const res=[];
  while(res.length<n&&pool.length){
    const tot=pool.reduce((a,x)=>a+x[1],0);let r=Math.random()*tot,k=0;
    for(;k<pool.length-1;k++){r-=pool[k][1];if(r<0)break}
    res.push(pool[k][0]);pool.splice(k,1);
  }
  return res;
};
const tirer=(liste,n)=>{const a=[...liste];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a.slice(0,n)};
const ts=ms=>Math.floor(ms/1000);
const MED=['🥇','🥈','🥉'];
const med=k=>MED[k]??'🏅';
const ligneGagnant=(g,u,k)=>med(k)+' <@'+u+'>'+(g.lots?.[k]?' — **'+g.lots[k]+'**':'');

export async function demarrerGiveaways(client,guild){
  let db=await lire('giveaways.json',{});
  // Chaque giveaway porte un horodatage "maj" (changé à chaque modification) : sert à comparer le fichier local et la sauvegarde Discord
  const vus=new Map();for(const [k,g] of Object.entries(db))vus.set(k,JSON.stringify({...g,maj:0}));
  let tSauv=null;
  const planifierSauvegarde=()=>{if(tSauv)return;tSauv=setTimeout(()=>{tSauv=null;sauvegarderDiscord().catch(e=>console.error('Sauvegarde giveaways :',e.message))},20000)};
  const sauver=()=>{
    for(const [k,g] of Object.entries(db)){const s=JSON.stringify({...g,maj:0});if(vus.get(k)!==s){vus.set(k,s);g.maj=Date.now()}}
    planifierSauvegarde();
    return ecrire('giveaways.json',db).catch(e=>console.error('Giveaways :',e.message));
  };
  const admin=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&['commandes-admin','moderator-only','moderation'].some(x=>norm(c.name).includes(x)));
  let salonGw=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).includes('giveaway'));
  if(!salonGw){
    try{
      const cat=guild.channels.cache.find(x=>x.type===ChannelType.GuildCategory&&norm(x.name).includes('accueil'));
      salonGw=await guild.channels.create({name:'🎁｜giveaways',type:ChannelType.GuildText,parent:cat?.id,
        topic:'Les giveaways du serveur : clique sur Participer pour tenter ta chance.',
        permissionOverwrites:[{id:guild.roles.everyone.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory],deny:[PermissionFlagsBits.SendMessages]},
          {id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ManageChannels]}],
        reason:'Salon des giveaways'});
      log('Salon créé : #'+salonGw.name);
    }catch(e){console.error('Salon giveaways :',e.message)}
  }
  const estStaff=m=>m?.permissions?.has(PermissionFlagsBits.ManageGuild)||m?.roles?.cache?.some(r=>STAFF.some(s=>norm(r.name).includes(s)));

  const barre=n=>n>=1?'👥 **'+n+'** participant'+(n>1?'s':''):'👥 Sois le premier à participer !';
  // ----- Bonus invitations : +1 chance par ami invité (compte > 7 jours, toujours présent au tirage), max 5 -----
  const MAXB=5,AGE=7*86400e3;
  let cache=new Map();
  async function rafraichir(){
    try{const l=await guild.invites.fetch();cache=new Map(l.map(i=>[i.code,{uses:i.uses??0}]));return l}
    catch(e){console.error('Invitations :',e.message);return null}
  }
  await rafraichir();
  client.on(Events.InviteCreate,i=>{if(i.guild?.id===guild.id)cache.set(i.code,{uses:i.uses??0})});
  client.on(Events.GuildMemberAdd,async m=>{
    try{
      if(m.guild.id!==guild.id||m.user.bot)return;
      const avant=cache;const l=await rafraichir();if(!l)return;
      let par=null;for(const i of l.values())if((i.uses??0)>(avant.get(i.code)?.uses??0)){par=i.inviter?.id;break}
      const textes=guild.channels.cache.filter(c=>c.type===ChannelType.GuildText);
      const salonLogs=textes.find(c=>/logs$/.test(norm(c.name)))??textes.find(c=>norm(c.name).includes('logs'));
      const journal=(titre,desc,couleur)=>salonLogs?.send({embeds:[new EmbedBuilder().setColor(couleur).setTitle(titre).setDescription(desc).setTimestamp()],allowedMentions:{parse:[]}}).catch(e=>console.error('Logs invitation :',e.message));
      if(!par){journal('📥 Nouveau membre','**'+m.user.tag+'** (<@'+m.id+'>)\nInvité par : inconnu (lien vanity, découverte ou invitation expirée)',0x95a5a6);return}
      if(par===m.id)return;
      if(Date.now()-m.user.createdTimestamp<AGE){log('Invité ignoré (compte trop récent) :',m.user.tag);journal('📥 Nouveau membre invité','**'+m.user.tag+'** (<@'+m.id+'>)\nInvité par : <@'+par+'>\n⚠️ Compte de moins de 7 jours : pas de bonus giveaway.',0xe67e22);return}
      let ok=false;const concernes=[];
      for(const [gid,g] of Object.entries(db))if(!g.fini&&!g.attente&&g.bonus){(g.inv??={})[m.id]=par;ok=true;if(g.participants.includes(par))concernes.push(g)}
      journal('📥 Nouveau membre invité','**'+m.user.tag+'** (<@'+m.id+'>)\nInvité par : <@'+par+'>'+(concernes.length?'\n🎟️ Bonus giveaway compté.':''),0x2ecc71);
      if(ok){await sauver();log('Invitation comptée :',m.user.tag,'par',par);for(const [gid,g] of Object.entries(db))if(!g.fini&&!g.attente&&g.bonus)planifierListe(gid)}
      // MP à l'invitant s'il participe à un giveaway en cours
      if(concernes.length){
        const inviteur=await client.users.fetch(par).catch(()=>null);
        const g=concernes[0];
        const msg='🎟️ **Bonus pris en compte !** Merci d’avoir invité **'+m.user.username+'** sur **'+guild.name+'**.\nPour le giveaway **'+g.prix+'**, tu as maintenant **'+(1+nbInv(g,par))+' chance'+(1+nbInv(g,par)>1?'s':'')+'** (maximum '+(1+MAXB)+'). Le compte invité doit rester sur le serveur jusqu’au tirage. 🍀';
        await inviteur?.send(msg).then(()=>log('MP bonus envoyé à',inviteur.tag)).catch(()=>{log('MP bonus impossible (MP fermés) :',par);journal('ℹ️ MP non délivré','<@'+par+'> a les messages privés fermés : bonus compté sans notification.',0x95a5a6)});
      }
    }catch(e){console.error('Invitation :',e.message)}
  });
  // Un invité qui quitte le serveur perd son bonus pour l'invitant : mise à jour immédiate
  client.on(Events.GuildMemberRemove,async m=>{
    try{
      if(m.guild.id!==guild.id)return;
      let ch=false;
      for(const [gid,g] of Object.entries(db))if(!g.fini&&!g.attente&&g.inv?.[m.id]){delete g.inv[m.id];ch=true;planifierListe(gid)}
      if(ch)await sauver();
    }catch(e){console.error('Départ invité :',e.message)}
  });
  async function bonus(g){
    const w={};
    for(const [mid,par] of Object.entries(g.inv??{})){
      if(!g.participants.includes(par)||(w[par]??0)>=MAXB)continue;
      if(await guild.members.fetch(mid).then(()=>true,()=>false))w[par]=(w[par]??0)+1;
    }
    for(const [u,n] of Object.entries(g.bonusManuel??{}))if(g.participants.includes(u))w[u]=Math.min(MAXB,(w[u]??0)+n);
    return w;
  }
  const nbInv=(g,u)=>Math.min(MAXB,Object.values(g.inv??{}).filter(p=>p===u).length+(g.bonusManuel?.[u]??0));

  // ----- Liste des participants : salon visible par le propriétaire uniquement -----
  const NOMLISTE='participants-giveaway';
  let salonListe=null,liste=await lire('giveaways-participants.json',{});
  const PROPRIO='135765909527724032'; // Winston_T : seul à voir les pseudos des participants
  async function trouverSalonListe(){
    if(salonListe)return salonListe;
    try{
      const droits=[{id:guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},
        {id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},
        {id:PROPRIO,type:1,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory]}];
      let c=guild.channels.cache.find(x=>x.type===ChannelType.GuildText&&norm(x.name).includes(NOMLISTE));
      if(!c){
        const cat=guild.channels.cache.find(x=>x.type===ChannelType.GuildCategory&&norm(x.name).includes('staff'));
        c=await guild.channels.create({name:'🎁｜'+NOMLISTE,type:ChannelType.GuildText,parent:cat?.id,topic:'Participants du giveaway : visible par le propriétaire uniquement.',permissionOverwrites:droits,reason:'Liste des participants du giveaway'});
        log('Salon créé :',c.name);
      }else{
        await c.permissionOverwrites.set(droits,'Accès propriétaire uniquement');
        await c.setTopic('Participants du giveaway : visible par le propriétaire uniquement.').catch(()=>{});
      }
      return salonListe=c;
    }catch(e){console.error('Salon liste participants :',e.message);return null}
  }
  async function majListe(id){
    const g=db[id];if(!g||g.attente||!g.msg)return;
    const c=await trouverSalonListe();if(!c)return;
    let txt;
    if(g.fini){
      txt=g.gagnants_ids?.length?'🏆 **Gagnant'+(g.gagnants_ids.length>1?'s':'')+'**\n'+g.gagnants_ids.map((u,k)=>ligneGagnant(g,u,k)).join('\n'):'😢 Personne n’a participé.';
    }else{
      const ch=u=>1+(g.bonus?nbInv(g,u):0);
      const total=g.participants.reduce((a,u)=>a+ch(u),0);
      const tri=[...g.participants].sort((a,b)=>ch(b)-ch(a));
      const pct=u=>(100*ch(u)/total).toFixed(1).replace('.',',')+' %';
      const lignes=tri.map((u,k)=>(k+1)+'. <@'+u+'> · '+(g.bonus&&nbInv(g,u)?'🎟️ +'+nbInv(g,u)+' · ':'')+ch(u)+' chance'+(ch(u)>1?'s':'')+' · **'+pct(u)+'**');
      txt='';let n=0;for(const l of lignes){if((txt+l).length>3500)break;txt+=l+'\n';n++}
      if(n<lignes.length)txt+='… et '+(lignes.length-n)+' autres';
      if(!txt)txt='Personne n’a encore participé.';
      else txt='**Classement des chances** (mis à jour en direct)\n'+txt+'\n🎲 Total : **'+total+'** tickets';
    }
    const e=new EmbedBuilder().setColor(g.fini?0xf1c40f:0xff4fd8).setTitle((g.fini?'🏁 Terminé · ':'🎁 En cours · ')+g.prix)
      .setDescription(txt)
      .addFields({name:'👥 Participants',value:g.participants.length+(g.seuil&&!g.fini&&!g.fin?' / '+g.seuil:''),inline:true},{name:'📍 Giveaway',value:'[Voir le message](https://discord.com/channels/'+guild.id+'/'+g.chan+'/'+g.msg+')',inline:true})
      .setFooter({text:'Mis à jour'}).setTimestamp();
    try{
      let m=liste[id]?await c.messages.fetch(liste[id]).catch(()=>null):null;
      if(m)await m.edit({embeds:[e],allowedMentions:{parse:[]}});
      else{m=await c.send({embeds:[e],allowedMentions:{parse:[]}});liste[id]=m.id;await ecrire('giveaways-participants.json',liste)}
    }catch(er){console.error('Liste participants :',er.message)}
  }
  // ----- Sauvegarde sur Discord : l'hébergeur peut remettre un ancien giveaways.json (déjà arrivé), on garde une copie dans le salon propriétaire -----
  let idSauv=null;
  async function trouverSauvegarde(c){
    if(idSauv){const m=await c.messages.fetch(idSauv).catch(()=>null);if(m)return m}
    const ms=await c.messages.fetch({limit:50});
    const m=ms.find(x=>x.author.id===client.user.id&&x.content.startsWith('💾 Sauvegarde')&&x.attachments.size);
    idSauv=m?.id??null;return m??null;
  }
  async function sauvegarderDiscord(){
    const c=await trouverSalonListe();if(!c)return;
    const fichier=new AttachmentBuilder(Buffer.from(JSON.stringify(db)),{name:'giveaways-sauvegarde.json'});
    const contenu='💾 Sauvegarde des giveaways · '+new Date().toLocaleString('fr-CH');
    const m=await trouverSauvegarde(c);
    if(m)await m.edit({content:contenu,files:[fichier],attachments:[],allowedMentions:{parse:[]}});
    else{const n=await c.send({content:contenu,files:[fichier],allowedMentions:{parse:[]}});idSauv=n.id}
  }
  async function restaurerDepuisDiscord(){
    const c=await trouverSalonListe();if(!c)return;
    const m=await trouverSauvegarde(c);if(!m)return;
    const b=await (await fetch(m.attachments.first().url)).json();
    let n=0;
    for(const [k,g] of Object.entries(b)){const l=db[k];if(!l||(g.maj??0)>(l.maj??0)){db[k]=g;vus.set(k,JSON.stringify({...g,maj:0}));n++;log('Restauré depuis la sauvegarde Discord :',g.prix)}}
    if(n)await ecrire('giveaways.json',db);
  }
  // ----- Archives : salon visible par le propriétaire uniquement, un message par giveaway terminé (gagnants compris) -----
  const NOMARCH='archives-giveaways';
  let salonArch=null,archives=await lire('giveaways-archives.json',{});
  async function trouverSalonArchives(){
    if(salonArch)return salonArch;
    try{
      const droits=[{id:guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},
        {id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]},
        {id:PROPRIO,type:1,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory]}];
      let c=guild.channels.cache.find(x=>x.type===ChannelType.GuildText&&norm(x.name).includes(NOMARCH));
      if(!c){
        const cat=guild.channels.cache.find(x=>x.type===ChannelType.GuildCategory&&norm(x.name).includes('staff'));
        c=await guild.channels.create({name:'🗄｜'+NOMARCH,type:ChannelType.GuildText,parent:cat?.id,topic:'Historique des giveaways terminés et de leurs gagnants : visible par le propriétaire uniquement.',permissionOverwrites:droits,reason:'Archives des giveaways'});
        log('Salon créé :',c.name);
      }else await c.permissionOverwrites.set(droits,'Accès propriétaire uniquement');
      return salonArch=c;
    }catch(e){console.error('Salon archives :',e.message);return null}
  }
  const montantLot=l=>{const m=String(l??'').replace(/[’']/g,'').match(/(\d+(?:[.,]\d+)?)/);return m?parseFloat(m[1].replace(',','.')):0};
  const montantGw=g=>(g.lots??[]).slice(0,Math.max(g.gagnants_ids?.length??0,0)).reduce((a,l)=>a+montantLot(l),0);
  const fmt=n=>(Number.isInteger(n)?String(n):n.toFixed(2))+'.-';
  async function majTotalArchives(c){
    const fin=Object.values(db).filter(x=>x.fini&&x.msg);
    const total=fin.reduce((a,x)=>a+montantGw(x),0);
    const e=new EmbedBuilder().setColor(0x2ecc71).setTitle('💰 Total distribué')
      .setDescription('**'+fmt(total)+'** sur **'+fin.length+'** giveaway'+(fin.length>1?'s':'')+' terminé'+(fin.length>1?'s':'')+'\n_(somme des lots remportés, mise à jour après chaque giveaway)_')
      .setTimestamp();
    try{
      if(archives._total){const o=await c.messages.fetch(archives._total).catch(()=>null);if(o)await o.delete().catch(()=>{})}
      const m=await c.send({embeds:[e],allowedMentions:{parse:[]}});archives._total=m.id;await ecrire('giveaways-archives.json',archives);
    }catch(er){console.error('Total archives :',er.message)}
  }
  async function majArchive(id){
    const g=db[id];if(!g||!g.fini||!g.msg)return;
    const c=await trouverSalonArchives();if(!c)return;
    const w=g.gagnants_ids??[];
    const e=new EmbedBuilder().setColor(0xf1c40f).setTitle('🏁 '+g.prix)
      .setDescription(w.length?'🏆 **Gagnant'+(w.length>1?'s':'')+'**\n'+w.map((u,k)=>ligneGagnant(g,u,k)).join('\n'):'😢 Personne n’a participé.')
      .addFields({name:'📅 Tirage',value:g.fin?'<t:'+ts(g.fin)+':F>':'—',inline:true},{name:'💰 Montant',value:fmt(montantGw(g)),inline:true},{name:'👥 Participants',value:String(g.participants.length),inline:true},{name:'📍 Giveaway',value:'[Voir le message](https://discord.com/channels/'+guild.id+'/'+g.chan+'/'+g.msg+')',inline:true})
      .setTimestamp(g.fin??Date.now());
    try{
      let m=archives[id]?await c.messages.fetch(archives[id]).catch(()=>null):null;
      if(m)await m.edit({embeds:[e],allowedMentions:{parse:[]}});
      else{m=await c.send({embeds:[e],allowedMentions:{parse:[]}});archives[id]=m.id;await ecrire('giveaways-archives.json',archives)}
    }catch(er){console.error('Archives giveaways :',er.message)}
    await majTotalArchives(c);
  }
  let fileArch=Promise.resolve();
  const planifierArchive=id=>{fileArch=fileArch.then(()=>majArchive(id)).catch(()=>{})};
  const filesListe={};
  const planifierListe=id=>{filesListe[id]=(filesListe[id]??Promise.resolve()).then(()=>majListe(id)).catch(()=>{})};

  // Pseudos des participants sous la carte (sans les chances) ; un champ d'embed est limité à 1024 caractères
  const listePseudos=g=>{
    if(!g.participants.length)return '';
    let s='',n=0;
    for(const u of g.participants){const m='<@'+u+'> ';if((s+m).length>900)break;s+=m;n++}
    return '\n'+s.trim()+(n<g.participants.length?'\n… et '+(g.participants.length-n)+' autres':'');
  };
  const carte=(g,fini)=>{
    const e=new EmbedBuilder().setColor(fini?0xf1c40f:0xff4fd8)
      .setAuthor({name:fini?'GIVEAWAY TERMINÉ':'GIVEAWAY EN COURS'})
      .setTitle('🎁 '+g.prix);
    const ic=guild.iconURL();if(ic)e.setThumbnail(ic);
    if(g.image)e.setImage(g.image);
    const desc=g.desc?g.desc+'\n\n':'';
    if(fini){
      const w=g.gagnants_ids?.length;
      e.setDescription(desc+(w?'🏆 **Gagnant'+(w>1?'s':'')+'**\n'+g.gagnants_ids.map((u,k)=>'> '+ligneGagnant(g,u,k)).join('\n'):'😢 Personne n’a participé.'))
       .addFields({name:'👥 Participants',value:String(g.participants.length),inline:true},{name:'🎤 Organisé par',value:'<@'+g.hote+'>',inline:true})
       .setFooter({text:'Terminé'}).setTimestamp(g.fin);
    }else{
      e.setDescription(desc+'Clique sur **🎉 Participer** pour tenter ta chance !\nReclique pour te retirer.'+(g.bonus?'\n\n🎟️ **Bonus** : chaque ami que tu invites sur le serveur pendant le giveaway = **+1 chance** (max '+MAXB+').':''))
       .addFields(g.fin?{name:'⏰ Fin',value:'<t:'+ts(g.fin)+':R>\n<t:'+ts(g.fin)+':f>',inline:true}
          :{name:'⏳ Départ du tirage',value:'Dès **'+g.seuil+' participants**, tirage **'+Math.round(g.delai/86400e3)+' jours** plus tard',inline:true},
        {name:'🏆 '+(g.lots?'Lots':'Gagnants'),value:g.lots?g.lots.map((l,k)=>med(k)+' '+l).join('\n'):String(g.nb),inline:true},
        {name:'🎤 Organisé par',value:'<@'+g.hote+'>',inline:true},
        {name:'\u200b',value:(g.fin?barre(g.participants.length):'👥 **'+g.participants.length+' / '+g.seuil+'** participants')+listePseudos(g)})
       .setFooter({text:'Bonne chance à tous 🍀'});if(g.fin)e.setTimestamp(g.fin);
    }
    return e;
  };
  const rangee=(id,fini,n=0)=>new ActionRowBuilder().addComponents(fini
    ?new ButtonBuilder().setCustomId('gw:reroll:'+id).setLabel('Nouveau tirage (staff)').setEmoji('🔄').setStyle(ButtonStyle.Secondary)
    :new ButtonBuilder().setCustomId('gw:join:'+id).setLabel(n?'Participer · '+n:'Participer').setEmoji('🎉').setStyle(ButtonStyle.Success));

  async function terminer(id){
    const g=db[id];if(!g||g.fini)return;
    g.fini=true;g.gagnants_ids=tirerP(g.participants,await bonus(g),g.nb);await sauver();
    try{
      const c=await guild.channels.fetch(g.chan);const m=await c.messages.fetch(g.msg);
      await m.edit({embeds:[carte(g,true)],components:[rangee(id,true)]});planifierListe(id);planifierArchive(id);
      g.gagnants_ids.forEach((u,k)=>client.users.send(u,'🎉 Tu as gagné **'+g.prix+(g.lots?.[k]?' ('+g.lots[k]+')':'')+'** au giveaway de **'+guild.name+'** ! Va vite voir <#'+g.chan+'> !').catch(()=>{}));
      await c.send({content:g.gagnants_ids.length?'🎊 Félicitations !\n'+g.gagnants_ids.map((u,k)=>ligneGagnant(g,u,k)).join('\n'):'Le giveaway **'+g.prix+'** est terminé, mais personne n’a participé.',
        reply:{messageReference:g.msg,failIfNotExists:false},allowedMentions:{users:g.gagnants_ids}});
      log('Terminé :',g.prix,'→',g.gagnants_ids.length,'gagnant(s)');
    }catch(e){console.error('Fin giveaway :',e.message)}
  }
  async function publier(g,cle){
    const cible=await guild.channels.fetch(g.chan);
    const rp=guild.roles.cache.find(r=>norm(r.name)==='ping giveaways');
    const m=await cible.send({content:'🎉 **NOUVEAU GIVEAWAY** 🎉 '+(g.everyone?'@everyone':(rp?'<@&'+rp.id+'>':'')),embeds:[carte(g,false)],components:[rangee('tmp',false)],allowedMentions:g.everyone?{parse:['everyone']}:{roles:rp?[rp.id]:[]}});
    g.msg=m.id;g.attente=false;if(cle)delete db[cle];db[m.id]=g;
    await m.edit({components:[rangee(m.id,false)]});await sauver();
    log('Publié :',g.prix);return m;
  }
  // Ajout manuel (une seule fois) de participants qui avaient cliqué pendant une coupure du bot
  // Bonus accordé à la main : Party a invité 2 personnes (+2 chances)
  try{await restaurerDepuisDiscord()}catch(e){console.error('Restauration sauvegarde :',e.message)}
  // Restauration du 11.12 : le fichier est revenu à une ancienne version (5 participants, sans compte à rebours).
  // Données reprises du classement du salon des participants (mis à jour le 10.12 à 16:30). Ne s'applique que si le tirage n'est pas déjà lancé.
  {
    const MSG='1577204728423776309';
    const PART=['606605127327154178','203957450691444738','288764833610858509','1243622947500064856','345555736610209794','1316852034984480894','1361440456331759656','705044741846204519','1514539422224482453','570044347727216650','927970580291022849','1182076779754696764'];
    const CIBLE={'606605127327154178':5,'203957450691444738':1}; // Parly +5, Arnaud +1
    let g=db[MSG];
    if(!g||!g.fini){ // à chaque démarrage tant que le tirage n'a pas eu lieu : on réintègre les 12 participants s'il en manque
      g??={prix:'Carte cadeau au choix (PSN, Microsoft Store ou Steam)',seuil:10,delai:7*86400e3,nb:3,lots:['50.-','30.-','10.-'],hote:'135765909527724032',chan:'1576993810754314396',msg:MSG,fini:false,desc:'',image:'',bonus:true,inv:{},participants:[]};
      for(const u of PART)if(!g.participants.includes(u))g.participants.push(u);
      g.fin=Date.UTC(2026,11,13,20,30); // 13.12.2026 21:30 (heure suisse)
      g.seuil??=10;g.delai??=7*86400e3;g.bonus=true;g.inv??={};
      const manuel=g.bonusManuel??={};
      for(const [u,t] of Object.entries(CIBLE)){const v=Object.values(g.inv).filter(p=>p===u).length;manuel[u]=Math.max(manuel[u]??0,t-v)}
      db[MSG]=g;
      if(!liste[MSG]){liste[MSG]='1578902612206690406';await ecrire('giveaways-participants.json',liste)}
      log('Giveaway restauré :',g.participants.length,'participants, tirage',new Date(g.fin).toLocaleString('fr-CH'));
    }
  }
  for(const g of Object.values(db))if(!g.fini&&!g.attente&&g.msg&&g.bonus){(g.bonusManuel??={})['606605127327154178']??=2}
  const AJOUTS=['288764833610858509','1243622947500064856','345555736610209794']; // ChrisG051290, eva, RYUK
  {
    const fait=await lire('giveaways-ajouts-fait.json',{});
    for(const [id,g] of Object.entries(db)){
      if(g.fini||g.attente||!g.msg||fait[id])continue;
      let n=0;for(const u of AJOUTS)if(!g.participants.includes(u)){g.participants.push(u);n++}
      fait[id]=true;if(n)log('Participants ajoutés manuellement :',n,'→',g.prix);
    }
    await sauver();await ecrire('giveaways-ajouts-fait.json',fait);
  }
  // nettoyage : un giveaway dont le message a été supprimé est retiré
  for(const [id,g] of Object.entries(db)){
    if(g.fini||g.attente||!g.msg)continue;
    try{const c=await guild.channels.fetch(g.chan);await c.messages.fetch(g.msg)}
    catch(e){if(e.code===10008||e.status===404){delete db[id];log('Giveaway supprimé retiré :',g.prix)}}
  }
  for(const [id,g] of Object.entries(db)){
    if(g.fini||g.attente||!g.msg)continue;
    try{const c=await guild.channels.fetch(g.chan);const m=await c.messages.fetch(g.msg);await m.edit({embeds:[carte(g,false)],components:[rangee(id,false,g.participants.length)]})}catch{}
  }
  await sauver();
  for(const [id,g] of Object.entries(db))if(!g.fini&&!g.attente&&g.msg)planifierListe(id);
  for(const [id,g] of Object.entries(db).filter(([,x])=>x.fini&&x.msg).sort((x,y)=>(x[1].fin??0)-(y[1].fin??0)))planifierArchive(id);
  setInterval(()=>{for(const [id,g] of Object.entries(db)){
    if(g.attente){if(Date.now()>=g.debut)publier(g,id).catch(e=>console.error('Publication :',e.message))}
    else if(!g.fini&&g.fin&&Date.now()>=g.fin)terminer(id)}},15000);

  if(salonGw){
    try{
      const info=new EmbedBuilder().setColor(0xff4fd8).setTitle('🎁 Comment participer ?')
        .setDescription('Quand un giveaway est en cours, il apparaît ici avec un bouton **🎉 Participer**.\n\n**1.** Clique sur **Participer** : c’est tout, tu es inscrit(e). Reclique pour te retirer.\n**2.** 🎟️ **Bonus** : chaque ami que tu invites sur le serveur pendant le giveaway te donne **+1 chance** (maximum +5). Le compte invité doit avoir plus de 7 jours et rester sur le serveur jusqu’au tirage.\n**3.** Le tirage est automatique à l’heure indiquée. Les gagnants sont annoncés ici et prévenus en message privé.\n\nActive le rôle **Ping Giveaways** dans <#'+(guild.channels.cache.find(c=>norm(c.name).includes('choisis-tes-roles'))?.id??salonGw.id)+'> pour être prévenu(e) à chaque nouveau giveaway.');
      const pi=await lire('giveaways-info.json',{});let mi=null;if(pi.id)mi=await salonGw.messages.fetch(pi.id).catch(()=>null);
      if(mi)await mi.edit({embeds:[info]});else{mi=await salonGw.send({embeds:[info]});await ecrire('giveaways-info.json',{id:mi.id});await mi.pin().catch(()=>{})}
    }catch(e){console.error('Info giveaways :',e.message)}
  }
  if(admin){
    const embed=new EmbedBuilder().setColor(0xff4fd8).setTitle('🎁 Giveaways Vice City').setDescription('Clique sur le bouton pour lancer un giveaway : récompense, durée (`30m`, `2h`, `3j`, `1sem`) et nombre de gagnants.\nIl sera publié dans '+(salonGw?'<#'+salonGw.id+'>':'ce salon')+' avec un bouton **Participer**. Le tirage se fait automatiquement.');
    const bouton=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('gw:creer').setLabel('Lancer un giveaway').setEmoji('🎁').setStyle(ButtonStyle.Success));
    try{
      const p=await lire('giveaways-panneau.json',{});let m=null;if(p.id)m=await admin.messages.fetch(p.id).catch(()=>null);
      if(m)await m.edit({embeds:[embed],components:[bouton]});else{m=await admin.send({embeds:[embed],components:[bouton]});await ecrire('giveaways-panneau.json',{id:m.id})}
      log('Panneau de création dans #'+admin.name);
    }catch(e){console.error('Panneau giveaways :',e.message)}
  }else log('Aucun salon staff trouvé (commandes-admin / moderator-only) : pas de panneau de création.');

  client.on(Events.InteractionCreate,async i=>{
    try{
      if(i.guildId!==guild.id)return;
      if(i.isButton()&&i.customId.startsWith('gw:')){
        const [,a,id]=i.customId.split(':');
        if(a==='creer'){
          if(!estStaff(i.member))return void await i.reply({content:'Réservé au staff.',flags:MessageFlags.Ephemeral});
          const champ=(cid,label,ph,style=TextInputStyle.Short,val,req=true)=>{const t=new TextInputBuilder().setCustomId(cid).setLabel(label).setPlaceholder(ph).setStyle(style).setRequired(req);if(val)t.setValue(val);return new ActionRowBuilder().addComponents(t)};
          await i.showModal(new ModalBuilder().setCustomId('gw:modal').setTitle('Nouveau giveaway').addComponents(
            champ('prix','Récompense','Ex : Clé Steam, Nitro, ...'),champ('duree','Durée','2h · 3j · 12.12.2026 00:00 · 10 participants + 7j',TextInputStyle.Short,'24h'),champ('nb','Gagnants ou lots par rang','1  ·  ou  50.-, 30.-, 10.-',TextInputStyle.Short,'1'),
            champ('desc','Description (facultatif)','Détails du lot, conditions...',TextInputStyle.Paragraph,undefined,false),
            champ('image','Image du lot, lien (facultatif)','https://...',TextInputStyle.Short,undefined,false)));
        }else if(a==='join'){
          const g=db[id];if(!g||g.fini||(g.fin&&Date.now()>=g.fin))return void await i.reply({content:'Ce giveaway est terminé.',flags:MessageFlags.Ephemeral});
          const k=g.participants.indexOf(i.user.id);
          if(k>=0){g.participants.splice(k,1)}else g.participants.push(i.user.id);
          await sauver();planifierListe(id);
          await i.reply({content:k>=0?'Tu ne participes plus. Reclique pour revenir !':'✅ Tu participes ! Bonne chance 🍀'+(g.bonus?'\n🎟️ Tes chances : **'+(1+nbInv(g,i.user.id))+'** (invite des amis pour en gagner jusqu’à '+(1+MAXB)+').':''),flags:MessageFlags.Ephemeral});
          let declenche=false;
          if(g.seuil&&!g.fin&&g.participants.length>=g.seuil){g.fin=Date.now()+g.delai;declenche=true;await sauver();log('Seuil atteint :',g.prix,'→ tirage',new Date(g.fin).toLocaleString('fr-CH'))}
          i.message.edit({embeds:[carte(g,false)],components:[rangee(id,false,g.participants.length)]}).catch(()=>{});
          if(declenche)i.channel.send({content:'🎯 **'+g.seuil+' participants atteints !** Le tirage au sort pour **'+g.prix+'** aura lieu <t:'+ts(g.fin)+':F> (<t:'+ts(g.fin)+':R>). Invite des amis pour augmenter tes chances 🎟️',reply:{messageReference:g.msg,failIfNotExists:false},allowedMentions:{parse:[]}}).catch(()=>{});
        }else if(a==='reroll'){
          if(!estStaff(i.member))return void await i.reply({content:'Réservé au staff.',flags:MessageFlags.Ephemeral});
          const g=db[id];if(!g)return;
          g.gagnants_ids=tirerP(g.participants,await bonus(g),g.nb);await sauver();
          await i.update({embeds:[carte(g,true)],components:[rangee(id,true)]});planifierArchive(id);
          await i.channel.send({content:g.gagnants_ids.length?'🔄 Nouveau tirage !\n'+g.gagnants_ids.map((u,k)=>ligneGagnant(g,u,k)).join('\n'):'Aucun participant.',allowedMentions:{users:g.gagnants_ids}});
        }
      }else if(i.isModalSubmit()&&i.customId==='gw:modal'){
        if(!estStaff(i.member))return void await i.reply({content:'Réservé au staff.',flags:MessageFlags.Ephemeral});
        const prix=i.fields.getTextInputValue('prix').trim().slice(0,200),brut=i.fields.getTextInputValue('nb').trim();
        const txt=i.fields.getTextInputValue('duree');
        let dDebut=0,d,seuil=null;
        const ms=norm(txt).match(/^(\d+)\s*(?:participants?|p)\s*[+>]\s*(.+)$/);
        if(ms){seuil=parseInt(ms[1],10);d=duree(ms[2])}
        else if(txt.includes('>')){const [x,y]=txt.split('>');dDebut=finExacte(x);d=finExacte(y);if(dDebut!=null&&dDebut<60e3)dDebut=0}
        else d=finExacte(txt);
        if(!d||d<=dDebut+60e3||d>120*86400e3||dDebut==null||(seuil!==null&&!(seuil>=2&&seuil<=500)))return void await i.reply({content:'Durée invalide (exemples : 30m, 2h, 3j, 12.12.2026 00:00, ou 02.12.2026 00:00 > 12.12.2026 00:00 pour programmer le début).',flags:MessageFlags.Ephemeral});
        let nb,lots=null;
        if(/^\d+$/.test(brut))nb=parseInt(brut,10);else{lots=brut.split(/[,;/]/).map(x=>x.trim()).filter(Boolean).map(x=>x.slice(0,40));nb=lots.length}
        if(!(nb>=1&&nb<=20))return void await i.reply({content:'Indique un nombre de gagnants (1 à 20) ou des lots séparés par des virgules (ex : 50.-, 30.-, 10.-).',flags:MessageFlags.Ephemeral});
        const cible=salonGw??i.channel;
        const desc=i.fields.getTextInputValue('desc').trim().slice(0,800);
        let image=i.fields.getTextInputValue('image').trim();if(image&&!/^https:\/\/\S+$/.test(image))image='';
        const g={prix,fin:seuil?null:Date.now()+d,seuil,delai:seuil?d:null,nb,hote:i.user.id,participants:[],chan:cible.id,msg:null,fini:false,desc,image,lots,bonus:true,inv:{}};
        if(dDebut>0){
          g.attente=true;g.debut=Date.now()+dDebut;db['p'+Date.now()]=g;await sauver();
          await i.reply({content:'🕒 Giveaway programmé : il sera publié dans <#'+cible.id+'> le <t:'+ts(g.debut)+':f> '+(g.fin?'et se terminera le <t:'+ts(g.fin)+':f>.':''),flags:MessageFlags.Ephemeral});
          log('Programmé :',prix,'début',new Date(g.debut).toLocaleString('fr-CH'));return;
        }
        await publier(g,null);
        await i.reply({content:'✅ Giveaway lancé dans <#'+cible.id+'>.',flags:MessageFlags.Ephemeral});
        log('Lancé :',prix,'par',i.user.tag);
      }
    }catch(e){console.error('Giveaway :',e.message);try{i.deferred||i.replied?0:await i.reply({content:'Erreur : '+e.message,flags:MessageFlags.Ephemeral})}catch{}}
  });
}
