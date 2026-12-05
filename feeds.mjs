import {PermissionFlagsBits,ChannelType} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[actus]',...a);
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}

// Flux suivis. Pour en ajouter : nouvelle ligne ici (type YouTube : channel_id du flux).
const FLUX=[
  {id:'rockstar-yt',nom:'Rockstar Games',url:'https://www.youtube.com/feeds/videos.xml?channel_id=UC6VcWc1rAoWdBCM0JxrRQ3A',attendu:'rockstar'}
];
const dec=s=>s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
export function lireFlux(xml){
  const titre=dec((xml.match(/<title>([^<]*)<\/title>/)||[])[1]||'');
  const items=[...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m=>{
    const b=m[1];
    return {id:(b.match(/<yt:videoId>([^<]+)</)||[])[1],titre:dec((b.match(/<title>([^<]*)</)||[])[1]||''),date:(b.match(/<published>([^<]+)</)||[])[1]};
  }).filter(x=>x.id);
  return {titre,items};
}

export async function demarrerFeeds(client,guild){
  const salon=guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).includes('actus-officielles'));
  if(!salon){log('Salon actus-officielles introuvable : fil désactivé.');return}
  await salon.permissionOverwrites.edit(client.user.id,{ViewChannel:true,SendMessages:true,EmbedLinks:true,ReadMessageHistory:true}).catch(e=>log('Droits #'+salon.name+' :',e.message));
  // Ping opt-in : seuls les membres ayant coché « Ping Actus » dans #choisis-tes-rôles sont notifiés.
  const rolePing=guild.roles.cache.find(r=>norm(r.name)==='ping actus');
  if(rolePing&&!rolePing.mentionable)await rolePing.setMentionable(true,'Ping des actus').catch(e=>log('Rôle Ping Actus non mentionnable :',e.message));
  if(!rolePing)log('Rôle « Ping Actus » introuvable : posts sans ping.');
  let vus=await lire('feeds.json',null);const premier=!vus;vus??={};
  async function verifier(f){
    try{
      const res=await fetch(f.url,{signal:AbortSignal.timeout(20000)});
      if(!res.ok)throw Error('HTTP '+res.status);
      const {titre,items}=lireFlux(await res.text());
      if(!norm(titre).includes(f.attendu)){log('Flux',f.id,'ignoré : titre inattendu « '+titre+' »');return}
      const deja=vus[f.id]??(vus[f.id]=[]);
      if(premier&&!deja.length){vus[f.id]=items.map(i=>i.id);await ecrire('feeds.json',vus);log('Flux',f.id,'initialisé ('+items.length+' vidéos connues, rien posté)');return}
      const neuf=items.filter(i=>!deja.includes(i.id)).reverse().slice(-3);
      for(const i of neuf){
        await salon.send({content:(rolePing?'<@&'+rolePing.id+'> ':'')+'📺 **'+f.nom+'** · nouvelle vidéo\n**'+i.titre+'**\nhttps://www.youtube.com/watch?v='+i.id,allowedMentions:{parse:[],roles:rolePing?[rolePing.id]:[]}});
        deja.push(i.id);log('Posté :',i.titre);
      }
      if(neuf.length||items.some(i=>!deja.includes(i.id))){vus[f.id]=[...new Set([...deja,...items.map(i=>i.id)])].slice(-200);await ecrire('feeds.json',vus)}
    }catch(e){console.error('Flux '+f.id+' :',e.message)}
  }
  const tour=async()=>{for(const f of FLUX)await verifier(f)};
  await tour();setInterval(tour,10*60000);
}
