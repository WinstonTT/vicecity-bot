import {ChannelType,PermissionFlagsBits} from 'discord.js';
import {readFile,writeFile,rename} from 'node:fs/promises';

const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[compteurs]',...a);
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}

export async function demarrerCompteurs(client,guild){
  const p=await lire('compteurs.json',{});
  const nom=n=>'👥｜Membres : '+n;
  async function trouverOuCreer(){
    let c=p.id?await guild.channels.fetch(p.id).catch(()=>null):null;
    if(c)return c;
    const cat=guild.channels.cache.find(x=>x.type===ChannelType.GuildCategory&&norm(x.name).includes('accueil'));
    c=await guild.channels.create({name:nom(guild.memberCount),type:ChannelType.GuildVoice,parent:cat?.id,position:0,
      permissionOverwrites:[{id:guild.roles.everyone.id,allow:[PermissionFlagsBits.ViewChannel],deny:[PermissionFlagsBits.Connect]},
        {id:client.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.Connect,PermissionFlagsBits.ManageChannels]}],
      reason:'Compteur de membres'});
    p.id=c.id;await ecrire('compteurs.json',p);log('Salon compteur créé :',c.name);
    return c;
  }
  const maj=async()=>{
    try{
      const g=await guild.fetch();const c=await trouverOuCreer();const n=nom(g.memberCount);
      if(c.name!==n){await c.setName(n);log('Mis à jour :',n)}
    }catch(e){console.error('Compteur :',e.message)}
  };
  await maj();setInterval(maj,10*60000);
}
