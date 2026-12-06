import {readFile,writeFile,rename} from 'node:fs/promises';
import {ChannelType} from 'discord.js';

// Remplace, dans les messages déjà postés, les anciens emojis personnalisés (supprimés) par le nouveau jeu « vc_* ».
// Le bot ne peut modifier que SES messages : les autres sont listés dans emojis-maj.json pour être corrigés à la main.
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[emojis-maj]',...a);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v,null,1));await rename(f+'.tmp',f)}

// ancien nom -> nouveau nom
const CORRESP={
  ps5_neon:'vc_ps5',vc_ps5:'vc_ps5',xbox_neon:'vc_xbox',vc_xbox:'vc_xbox',vc_pc:'vc_pc',
  vc_voiture:'vc_voiture',vc_flamme:'vc_flamme',vc_alligator:'vc_alligator',
  vc_giveaway:'vc_cadeau',vc_nospoil:'vc_sans_spoiler',vc_spoil:'vc_spoiler_ok',
  vc_actus:'vc_megaphone',vc_event:'vc_calendrier',vc_dollars:'vc_billets',
  vc2_trophy:'vc_trophee',vc2_warning:'vc_alerte',vc2_speaker:'vc_megaphone',vc2_thumbsup:'vc_pouce',
  vc2_ticket:'vc_ticket',vc2_shield:'vc_bouclier',vc2_clap:'vc_clap',vc2_laugh:'vc_rire',
  vc2_camera:'vc_photo',vc2_brain:'vc_cerveau',vc2_mic:'vc_micro',
  ...Object.fromEntries([...Array(10).keys()].map(n=>['vc2_'+n,'vc_chiffre_'+n]))
};
const RE=/<(a?):([A-Za-z0-9_]+):(\d+)>/g;

export async function demarrerEmojisMaj(client,guild){
  try{if(JSON.parse(await readFile('emojis-maj-fait.json','utf8'))?.version===1)return}catch{}
  try{if(JSON.parse(await readFile('emojis-fait.json','utf8'))?.version!==1)return}catch{return}   // attend que le nouveau jeu soit installé
  await guild.emojis.fetch();
  const nouveaux=new Map([...guild.emojis.cache.values()].filter(e=>e.name.startsWith('vc_')).map(e=>[e.name,e]));
  if(!nouveaux.size){log('Nouveaux emojis introuvables, rien à faire.');return}
  const vivants=new Set([...guild.emojis.cache.keys()]);
  const inconnus=new Map(),rapport={remplaces:0,messagesModifies:0,aCorrigerAMain:[],sansEquivalent:{}};
  const remplace=txt=>typeof txt==='string'?txt.replace(RE,(m,a,nom,id)=>{
    if(vivants.has(id))return m;                       // emoji actuel : on ne touche pas
    const cible=nouveaux.get(CORRESP[nom]);
    if(!cible){rapport.sansEquivalent[nom]=(rapport.sansEquivalent[nom]||0)+1;return m}
    rapport.remplaces++;return '<:'+cible.name+':'+cible.id+'>';
  }):txt;
  const salons=[...guild.channels.cache.values()].filter(c=>[ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(c.type)&&c.viewable&&c.permissionsFor(client.user).has('ReadMessageHistory'));
  for(const c of salons){
    let avant,vus=0;
    while(vus<500){
      let lot;try{lot=await c.messages.fetch({limit:100,...(avant?{before:avant}:{})})}catch(e){log('#'+c.name+' : '+e.message);break}
      if(!lot.size)break;
      for(const m of lot.values()){
        avant=m.id;vus++;
        const texte=JSON.stringify([m.content,m.embeds.map(e=>e.toJSON())]);
        if(!new RegExp(RE.source).test(texte))continue;
        const embeds=m.embeds.map(e=>{const j=e.toJSON();
          j.title=remplace(j.title);j.description=remplace(j.description);
          if(j.footer)j.footer.text=remplace(j.footer.text);
          if(j.author)j.author.name=remplace(j.author.name);
          if(j.fields)j.fields=j.fields.map(f=>({...f,name:remplace(f.name),value:remplace(f.value)}));
          return j});
        const contenu=remplace(m.content);
        const change=contenu!==m.content||JSON.stringify(embeds)!==JSON.stringify(m.embeds.map(e=>e.toJSON()));
        if(!change){continue}
        if(m.author.id!==client.user.id){rapport.aCorrigerAMain.push({salon:c.name,auteur:m.author.tag,lien:m.url});continue}
        try{await m.edit({content:contenu,embeds,allowedMentions:{parse:[]}});rapport.messagesModifies++;await pause(1000)}
        catch(e){log('Modification impossible dans #'+c.name+' : '+e.message)}
      }
      if(lot.size<100)break;
    }
  }
  await ecrire('emojis-maj.json',rapport);
  await ecrire('emojis-maj-fait.json',{version:1,date:new Date().toISOString()});
  log('Terminé : '+rapport.remplaces+' emoji(s) remplacé(s) dans '+rapport.messagesModifies+' message(s) du bot ; '+rapport.aCorrigerAMain.length+' message(s) d’autres auteurs à corriger à la main ; sans équivalent : '+(Object.keys(rapport.sansEquivalent).join(', ')||'aucun')+'.');
}
