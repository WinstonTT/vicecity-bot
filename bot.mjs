import {readFile,writeFile,rename} from 'node:fs/promises';
import {setTimeout as pause} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
if(process.send)process.on('disconnect',()=>process.exit(0));
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const guild='1570512081743249588';
const titles={console:'🎮 PS5 et Xbox Series X|S',multi:'🌐 Multijoueur de GTA VI',pc:'🖥️ Version PC'};
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit'});
export function panel(data,now=new Date()){
  const lines=['**🌴 GTA 6 Vice City FR · Calendrier des sorties**'];
  for(const [key,title] of Object.entries(titles)){
    const entry=data[key];
    if(!entry) throw Error('Rubrique manquante : '+key);
    const url=new URL(entry.source);
    if(url.protocol!=='https:' || !/(^|\.)rockstargames\.com$/.test(url.hostname)) throw Error('Source Rockstar requise pour '+key);
    let status='En attente d’une date officielle';
    if(entry.date!==null){
      const d=new Date(entry.date+'T00:00:00Z');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==entry.date) throw Error('Date invalide pour '+key);
      const days=(+d-Date.parse(calendar.format(now)+'T00:00:00Z'))/86400000;
      const label=d.toLocaleDateString('fr-CH',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
      status=days>0?'J−'+days+' · '+label:days===0?'🎉 Disponible dès aujourd’hui · '+label:'✅ Disponible depuis le '+label;
    }
    lines.push('**'+title+'**\n'+status+' · [Rockstar](<'+url.href+'>)');
  }
  return lines.join('\n\n');
}
const readData=async()=>JSON.parse(await readFile('sorties.json','utf8'));
async function api(method,path,body){
  for(;;){
    const res=await fetch('https://discord.com/api/v10'+path,{method,headers:{Authorization:'Bot '+process.env.DISCORD_TOKEN,'Content-Type':'application/json'},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    const result=await res.json();
    if(res.status===429){await pause(Math.max(1000,1000*Number(result.retry_after||5)));continue}
    if(!res.ok)throw Object.assign(Error('Discord '+res.status+' : '+result.message),{code:result.code});
    return result;
  }
}
async function run(){
  if(process.argv.includes('--preview')){console.log(panel(await readData()));return}
  if(!process.env.DISCORD_TOKEN)throw Error('Configure DISCORD_TOKEN dans le fichier .env.');
  const channelId=process.env.DISCORD_CHANNEL_ID;
  if(!/^\d{17,20}$/.test(channelId||'')) throw Error('Configure DISCORD_CHANNEL_ID dans .env.');
  const channel=await api('GET','/channels/'+channelId);
  if(channel.guild_id!==guild)throw Error('Ce salon ne fait pas partie de GTA 6 Vice City FR.');
  const path='/channels/'+channelId+'/messages';
  const cache='message-'+channelId+'.json';
  let id=null,last='';
  try{id=JSON.parse(await readFile(cache,'utf8')).id;if(!/^\d{17,20}$/.test(id))throw Error('Identifiant de message invalide.')}catch(e){if(e.code!=='ENOENT')throw e}
  for(;;){
    try{
      const content=panel(await readData());
      if(content!==last){
        const body={content,allowed_mentions:{parse:[]}};
        if(id){try{await api('PATCH',path+'/'+id,body)}catch(e){if(e.code!==10008)throw e;id=null}}
        if(!id){const sent=await api('POST',path,body);id=sent.id}
        await writeFile(cache+'.tmp',JSON.stringify({id}));await rename(cache+'.tmp',cache);
        last=content;console.log('Tableau à jour.');
      }
    }catch(e){console.error(e.message)}
    await pause(60000);
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url))run().catch(e=>{console.error(e.message);process.exitCode=1});

