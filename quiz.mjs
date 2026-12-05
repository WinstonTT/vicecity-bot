import {EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,Events,MessageFlags} from 'discord.js';
import {readFile,writeFile,rename,unlink,access} from 'node:fs/promises';

// Quiz GTA hebdomadaire : publié le samedi à 18h dans #événements, solution le dimanche à 18h.
// Questions : fichier quiz-questions.json (modifiable) ; sinon la banque intégrée ci-dessous.
const norm=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const log=(...a)=>console.log(new Date().toLocaleTimeString('fr-CH'),'[quiz]',...a);
async function lire(f,d){try{return JSON.parse(await readFile(f,'utf8'))}catch{return d}}
async function ecrire(f,v){await writeFile(f+'.tmp',JSON.stringify(v));await rename(f+'.tmp',f)}
const H=3600e3,J=24*H,L=['A','B','C','D'];

// [question, bonne réponse, [3 mauvaises réponses], explication]
const BANQUE=[
 ['Comment s’appelle l’État fictif où se déroule GTA VI ?','Leonida',['Floridia','Vice State','Miamara'],'GTA VI se passe dans l’État de Leonida, inspiré de la Floride.'],
 ['Quels sont les prénoms des deux protagonistes de GTA VI ?','Lucia et Jason',['Lucia et Carl','Maria et Jason','Lucia et Tommy'],'Lucia et Jason sont le duo central de GTA VI.'],
 ['Quelle ville fictive est au cœur de GTA VI ?','Vice City',['Liberty City','Los Santos','San Fierro'],'Vice City, inspirée de Miami, fait son grand retour.'],
 ['Quel studio développe la série GTA ?','Rockstar Games',['Ubisoft','Naughty Dog','Bethesda'],'La série est développée et éditée par Rockstar Games.'],
 ['En quelle année est sorti GTA : Vice City ?','2002',['2001','2004','2006'],'GTA Vice City est sorti en 2002, un an après GTA III.'],
 ['En quelle année est sorti GTA V ?','2013',['2011','2015','2012'],'GTA V est sorti en septembre 2013.'],
 ['En quelle année est sorti GTA : San Andreas ?','2004',['2003','2005','2002'],'San Andreas est sorti en 2004.'],
 ['Quel était le protagoniste de GTA : Vice City ?','Tommy Vercetti',['Carl Johnson','Niko Bellic','Claude'],'Tommy Vercetti, doublé par Ray Liotta.'],
 ['Quel est le protagoniste de GTA : San Andreas ?','Carl « CJ » Johnson',['Tommy Vercetti','Franklin Clinton','Niko Bellic'],'Carl « CJ » Johnson revient à Los Santos.'],
 ['Quels sont les trois protagonistes de GTA V ?','Michael, Franklin et Trevor',['Michael, Franklin et Lamar','Trevor, Niko et Franklin','Michael, Tommy et Trevor'],'GTA V a introduit trois personnages jouables.'],
 ['Dans quelle ville fictive se déroule GTA V ?','Los Santos',['Liberty City','Vice City','Las Venturas'],'Los Santos, inspirée de Los Angeles.'],
 ['Quelle ville fictive est le décor de GTA IV ?','Liberty City',['Los Santos','Vice City','San Fierro'],'GTA IV (2008) se déroule à Liberty City, inspirée de New York.'],
 ['Quelle ville réelle a inspiré Vice City ?','Miami',['Los Angeles','New York','Las Vegas'],'Vice City s’inspire de Miami et de la Floride des années 80.'],
 ['En quelle année est sorti GTA III ?','2001',['1999','2002','2003'],'GTA III (2001) a lancé le virage en 3D de la série.'],
 ['En quelle année est sorti le tout premier GTA ?','1997',['1995','1999','2000'],'Le premier GTA date de 1997.'],
 ['En quelle année est sorti Red Dead Redemption 2 ?','2018',['2016','2019','2017'],'RDR2, aussi de Rockstar, est sorti en octobre 2018.'],
 ['Quand a été dévoilé le premier trailer de GTA VI ?','Décembre 2023',['Mai 2025','Juin 2022','Novembre 2024'],'Le premier trailer est sorti début décembre 2023.'],
 ['Quand est sorti le deuxième trailer de GTA VI ?','Mai 2025',['Décembre 2023','Septembre 2024','Janvier 2026'],'Le trailer 2 est sorti en mai 2025.'],
 ['Sur quelles consoles GTA VI est-il sorti en premier ?','PS5 et Xbox Series X|S',['PS4 et Xbox One','PS5 et Switch 2','Uniquement PS5'],'Le lancement console s’est fait sur PS5 et Xbox Series X|S.'],
 ['Quelle radio de GTA Vice City diffuse du hard rock et du métal ?','V-Rock',['Flash FM','Wave 103','Emotion 98.3'],'V-Rock est la station rock/métal de Vice City.']
];

export async function demarrerQuiz(client,guild){
  const ext=await lire('quiz-questions.json',null);
  const Q=Array.isArray(ext)&&ext.length?ext:BANQUE.map(([q,b,m,e])=>({q,bonne:b,mauvaises:m,expl:e}));
  const db=await lire('quiz.json',{suivant:0,courant:null,scores:{},semaine:''});
  db.scores??={};
  const sauver=()=>ecrire('quiz.json',db);
  const salon=()=>guild.channels.cache.find(c=>c.type===ChannelType.GuildText&&norm(c.name).includes('evenements'));
  const semaineDe=d=>{const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));t.setUTCDate(t.getUTCDate()+4-(t.getUTCDay()||7));const y=t.getUTCFullYear();return y+'-S'+Math.ceil(((t-new Date(Date.UTC(y,0,1)))/J+1)/7)};
  const mel=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};

  const lignes=c=>c.options.map((o,i)=>'**'+L[i]+'** · '+o).join('\n');
  const boutons=(c,off)=>[new ActionRowBuilder().addComponents(c.options.map((_,i)=>new ButtonBuilder().setCustomId('quiz:'+c.id+':'+i).setLabel(L[i]).setStyle(ButtonStyle.Primary).setDisabled(!!off)))];

  async function publier(){
    const ch=salon();if(!ch){log('Salon événements introuvable.');return false}
    try{await ch.permissionOverwrites.edit(client.user.id,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true,EmbedLinks:true})}
    catch(e){log('Droits du salon :',e.message)}
    if(db.courant&&!db.courant.revele)await reveler();
    const q=Q[db.suivant%Q.length];db.suivant++;
    const options=mel([q.bonne,...q.mauvaises]);
    const c={id:String(Date.now()),question:q.q,options,bonne:options.indexOf(q.bonne),expl:q.expl,t:Date.now(),rep:{},revele:false,msg:null};
    let role=guild.roles.cache.find(r=>norm(r.name)==='ping evenements');
    if(role&&!role.mentionable&&!ch.permissionsFor(client.user)?.has('MentionEveryone'))role=null;
    const e=new EmbedBuilder().setColor(0xff4fd8).setTitle('🧠 Quiz GTA de la semaine')
      .setDescription('**'+c.question+'**\n\n'+lignes(c))
      .addFields({name:'⏰ Fin',value:'Réponds avant <t:'+Math.floor((c.t+J)/1000)+':F> — solution et classement ensuite.'})
      .setFooter({text:'Une seule réponse par personne · 1 point par bonne réponse'});
    const m=await ch.send({content:role?'<@&'+role.id+'>':undefined,embeds:[e],components:boutons(c),allowedMentions:{roles:role?[role.id]:[]}});
    c.msg=m.id;c.canal=ch.id;db.courant=c;db.semaine=semaineDe(new Date());await sauver();
    log('Quiz publié dans #'+ch.name);return true;
  }

  async function reveler(){
    const c=db.courant;if(!c||c.revele)return;
    const ch=await guild.channels.fetch(c.canal).catch(()=>null);
    const ids=Object.keys(c.rep),bons=ids.filter(id=>c.rep[id]===c.bonne);
    for(const id of bons){const s=(db.scores[id]??={pts:0,jou:0});s.pts++}
    for(const id of ids){(db.scores[id]??={pts:0,jou:0}).jou++}
    c.revele=true;await sauver();
    const top=Object.entries(db.scores).sort((a,b)=>b[1].pts-a[1].pts||a[1].jou-b[1].jou).slice(0,3).filter(([,s])=>s.pts>0);
    const med=['🥇','🥈','🥉'];
    const e=new EmbedBuilder().setColor(0x2ecc71).setTitle('✅ Solution du quiz')
      .setDescription('**'+c.question+'**\n\n'+lignes(c)+'\n\n➡️ Bonne réponse : **'+L[c.bonne]+' · '+c.options[c.bonne]+'**\n'+c.expl)
      .addFields(
        {name:'📊 Participation',value:ids.length?bons.length+' bonne'+(bons.length>1?'s':'')+' réponse'+(bons.length>1?'s':'')+' sur '+ids.length+' participant'+(ids.length>1?'s':''):'Personne n’a participé cette fois.'},
        {name:'🏆 Classement général',value:top.length?top.map(([id,s],i)=>med[i]+' <@'+id+'> — **'+s.pts+'** pt'+(s.pts>1?'s':'')).join('\n'):'—'});
    if(ch){
      try{await ch.messages.edit(c.msg,{components:boutons(c,true)})}catch{}
      await ch.send({embeds:[e],allowedMentions:{parse:[]}}).catch(err=>console.error('Quiz solution :',err.message));
    }
    log('Solution publiée ('+bons.length+'/'+ids.length+')');
  }

  client.on(Events.InteractionCreate,async i=>{
    try{
      if(i.guildId!==guild.id||!i.isButton()||!i.customId.startsWith('quiz:'))return;
      const [,id,n]=i.customId.split(':'),c=db.courant;
      if(!c||c.id!==id||c.revele||Date.now()>c.t+J)return void await i.reply({content:'⏰ Ce quiz est terminé.',flags:MessageFlags.Ephemeral});
      if(i.user.id in c.rep)return void await i.reply({content:'Tu as déjà répondu à ce quiz — solution demain !',flags:MessageFlags.Ephemeral});
      c.rep[i.user.id]=Number(n);await sauver();
      await i.reply({content:'✅ Réponse enregistrée ! Solution et classement à la fin du quiz.',flags:MessageFlags.Ephemeral});
    }catch(e){console.error('Quiz interaction :',e.message)}
  });

  async function verifier(){
    try{
      let force=false;try{await access('quiz-maintenant.txt');force=true}catch{}
      if(force){await unlink('quiz-maintenant.txt').catch(()=>{});await publier();return}
      const d=new Date(),c=db.courant;
      if(c&&!c.revele&&Date.now()>=c.t+J)await reveler();
      const sam18=(d.getDay()===6&&d.getHours()>=18)||d.getDay()===0;   // samedi 18h → dimanche (rattrapage si PC éteint)
      if(sam18&&db.semaine!==semaineDe(d)&&(!db.courant||Date.now()-db.courant.t>3*J))await publier();
    }catch(e){console.error('Quiz :',e.message)}
  }
  setInterval(verifier,10*60*1000);verifier();
  log('Quiz hebdo actif (samedi 18h). '+Q.length+' questions.');
}
