import { Client, GatewayIntentBits as I, Options, Events, MessageFlags, Partials } from 'discord.js';
import { createServer } from 'node:http';
import { commands, parsePrefix, allowed } from './registry.js';
import { Store } from './store.js';
import { component, tick, memberJoined, moderateMessage } from './features.js';
import { extraComponent, extraMessage, extraTick, syncLevels, applyPresence, guardEvent } from './extras.js';
import { autoChat } from './autochat.js';
import {stickyMessage,stickyTick} from './sticky.js';
import {commandsBlocked,alwaysAllowed,replyKey} from './prefix-plus.js';
import {counterTick} from './counters.js';
import {arcadeComponent} from './arcade.js';
import {collectComponent} from './collect.js';
import {inviteComponent,inviteCreated,inviteDeleted,inviteJoined,inviteTick,primeInvites} from './invites.js';
import {takeSnapshot} from './recovery.js';
import {logEvent,deletedBy} from './eventlog.js';

export class Cooldowns {
  constructor(){this.items=new Map();}
  take(key,duration=2000,now=Date.now()) {const until=this.items.get(key)??0;if(until>now)throw new Error(`Wait ${Math.ceil((until-now)/1000)} seconds.`);this.items.set(key,now+duration);}
  sweep(now=Date.now()){for(const [key,until]of this.items)if(until<=now)this.items.delete(key);}
}
export function createClient() {
  return new Client({intents:[I.Guilds,I.GuildMessages,I.MessageContent,I.GuildMembers,I.GuildInvites],allowedMentions:{parse:[],repliedUser:false},
    partials:[Partials.Message],
    makeCache:Options.cacheWithLimits({...Options.DefaultMakeCacheSettings,MessageManager:100,ReactionManager:0,PresenceManager:0,GuildMemberManager:{maxSize:100,keepOverLimit:member=>member.id===member.client.user?.id},UserManager:{maxSize:200,keepOverLimit:user=>user.id===user.client.user?.id}}),
    sweepers:{...Options.DefaultSweeperSettings,messages:{interval:300,lifetime:1800}}});
}
export function safeError(error) {
  if(error.code===50013)return 'Missing permissions. Check my role position and channel permissions.';
  if(error.code===50001)return 'I cannot access that channel or resource.';
  if(error.code===10007)return 'That member is not in this server.';
  if(error.code===10026)return 'That user is not banned.';
  if(error.code)return `Discord rejected this action (code ${error.code}).`;
  return error.message?.slice(0,1500)??'The command failed. Try again.';
}
export async function makeContext(client,store,source,args={},isInteraction=false) {
  const guild=source.guild;if(!guild)throw new Error('Use commands inside a server.');
  const user=isInteraction?source.user:source.author;
  const [member,bot]=await Promise.all([guild.members.fetch({user:user.id,force:true}),guild.members.fetchMe()]);
  return {client,store,guild,user,member,bot,channel:source.channel,args,isInteraction,
    async reply(payload){const normalized=typeof payload==='string'?{content:payload}:payload;const body={...normalized,allowedMentions:{parse:[],repliedUser:false}};if(isInteraction)return source.editReply(body);return source.channel.send(body);}
  };
}
export function healthServer(client,port) {
  const server=createServer((req,res)=>{if(req.url!=='/health'){res.writeHead(404);res.end();return;}
    const ready=client.isReady();res.writeHead(ready?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({ready,uptimeSeconds:Math.floor(process.uptime()),rssMiB:Math.round(process.memoryUsage().rss/1048576)}));
  });server.listen(port,'0.0.0.0');return server;
}
export async function start() {
  const token=process.env.DISCORD_TOKEN;if(!token)throw new Error('Set DISCORD_TOKEN in your private .env file before starting.');
  const client=createClient(),store=new Store(`${process.env.DATA_DIR??'./data'}/core.sqlite`),cooldowns=new Cooldowns();
  const intervals=[];let health;
  client.once(Events.ClientReady,()=>{console.log(`CORE online as ${client.user.tag}; ${commands.length} subcommands loaded.`);applyPresence(client,store);primeInvites(client,store).catch(e=>console.error('Invite setup:',e.code??e.name));for(const guild of client.guilds.cache.values())takeSnapshot(guild,store).catch(e=>console.error('Recovery snapshot:',e.code??e.name));});
  client.on(Events.Error,e=>console.error('Discord client error:',e.code??e.name));
  client.on(Events.GuildMemberAdd,async m=>{
    let inviterId=null;
    try{inviterId=await inviteJoined(m,store);}catch(e){console.error('Invite attribution:',e.code??e.name);}
    await Promise.all([memberJoined(m,store,inviterId),guardEvent(m.guild,'joins',store)]).catch(e=>console.error('Member event:',e.code??e.name));
  });
  client.on(Events.GuildMemberRemove,m=>store.forfeitInviteJoin(m.guild.id,m.id));
  client.on(Events.InviteCreate,inviteCreated);
  client.on(Events.InviteDelete,inviteDeleted);
  client.on(Events.ChannelDelete,ch=>{if(ch.guild)guardEvent(ch.guild,'channel deletions',store).catch(e=>console.error('Guard:',e.code??e.name));});
  client.on(Events.ChannelCreate,ch=>{if(ch.guild)takeSnapshot(ch.guild,store).catch(e=>console.error('Recovery snapshot:',e.code??e.name));});
  client.on(Events.GuildRoleCreate,role=>takeSnapshot(role.guild,store).catch(e=>console.error('Recovery snapshot:',e.code??e.name)));
  client.on(Events.MessageUpdate,async(before,after)=>{
    if(!after.guildId||after.author?.bot)return;
    const oldText=before.content??'',newText=after.content??'';
    if(oldText===newText)return;
    try{await logEvent(store,after.guild,'Message edited',[
      {name:'Author',value:`<@${after.author?.id??'0'}> (${after.author?.tag??'unknown'})`,inline:true},
      {name:'Channel',value:`<#${after.channelId}>`,inline:true},
      {name:'Before',value:oldText||'(empty)'},
      {name:'After',value:newText||'(empty)'},
      {name:'Message',value:`[Jump to message](${after.url})`}
    ]);}catch(e){console.error('Log edit:',e.code??e.name);}
  });
  client.on(Events.MessageDelete,async message=>{
    if(!message.guildId)return;
    const guild=message.guild??client.guilds.cache.get(message.guildId);if(!guild)return;
    if(message.author?.bot)return;
    try{
      const by=await deletedBy(guild,message.channelId,message.id);
      const files=message.attachments?.size?[...message.attachments.values()].map(a=>`${a.name} (${Math.max(1,Math.round((a.size??0)/1024))} KB) ${a.url}`).join('\n'):null;
      await logEvent(store,guild,'Message deleted',[
        {name:'Author',value:message.author?`<@${message.author.id}> (${message.author.tag})`:'Unknown',inline:true},
        {name:'Channel',value:`<#${message.channelId}>`,inline:true},
        {name:'Deleted by',value:by??'(not in the audit log)',inline:true},
        {name:'Content',value:message.content||'(no text)'},
        {name:'Attachments',value:files}
      ]);
    }catch(e){console.error('Log delete:',e.code??e.name);}
  });
  client.on(Events.MessageBulkDelete,async(messages,channel)=>{
    const guild=channel.guild;if(!guild)return;
    const rows=[...messages.values()].filter(m=>!m.author?.bot).slice(0,20).map(m=>`${m.author?.tag??'Unknown'}: ${(m.content||'(no text)').slice(0,200)}`);
    await logEvent(store,guild,'Messages bulk deleted',[
      {name:'Channel',value:`<#${channel.id}>`,inline:true},
      {name:'Count',value:String(messages.size),inline:true},
      {name:'Messages',value:rows.join('\n')||'(no text)'}
    ]).catch(e=>console.error('Log bulk delete:',e.code??e.name));
  });
  client.on(Events.GuildMemberAdd,m=>logEvent(store,m.guild,'Member joined',[
    {name:'Member',value:`<@${m.id}> (${m.user.tag})`,inline:true},
    {name:'Account created',value:`<t:${Math.floor(m.user.createdTimestamp/1000)}:R>`,inline:true},
    {name:'Members now',value:String(m.guild.memberCount),inline:true}
  ]).catch(e=>console.error('Log join:',e.code??e.name)));
  client.on(Events.GuildMemberRemove,m=>logEvent(store,m.guild,'Member left',[
    {name:'Member',value:`${m.user.tag} (${m.id})`,inline:true},
    {name:'Joined',value:m.joinedTimestamp?`<t:${Math.floor(m.joinedTimestamp/1000)}:R>`:'unknown',inline:true},
    {name:'Members now',value:String(m.guild.memberCount),inline:true}
  ]).catch(e=>console.error('Log leave:',e.code??e.name)));
  client.on(Events.GuildMemberUpdate,async(before,after)=>{
    if(after.user.bot)return;
    const added=[...after.roles.cache.values()].filter(r=>!before.roles.cache.has(r.id)).map(r=>`<@&${r.id}>`);
    const removed=[...before.roles.cache.values()].filter(r=>!after.roles.cache.has(r.id)).map(r=>`<@&${r.id}>`);
    const renamed=before.nickname!==after.nickname;
    if(!renamed&&!added.length&&!removed.length)return;
    const fields=[{name:'Member',value:`<@${after.id}> (${after.user.tag})`}];
    if(renamed)fields.push({name:'Nickname',value:`${before.nickname??before.user.username} → ${after.nickname??after.user.username}`});
    if(added.length)fields.push({name:'Roles added',value:added.join(', ')});
    if(removed.length)fields.push({name:'Roles removed',value:removed.join(', ')});
    await logEvent(store,after.guild,'Member updated',fields).catch(e=>console.error('Log member update:',e.code??e.name));
  });
  client.on(Events.ChannelCreate,ch=>{if(ch.guild)logEvent(store,ch.guild,'Channel created',[{name:'Channel',value:`<#${ch.id}> (${ch.name})`,inline:true},{name:'Type',value:String(ch.type),inline:true}]).catch(e=>console.error('Log channel create:',e.code??e.name));});
  client.on(Events.ChannelDelete,ch=>{if(ch.guild)logEvent(store,ch.guild,'Channel deleted',[{name:'Name',value:ch.name,inline:true},{name:'Type',value:String(ch.type),inline:true}]).catch(e=>console.error('Log channel delete:',e.code??e.name));});
  client.on(Events.ChannelUpdate,(before,after)=>{
    if(!after.guild)return;
    const fields=[];
    if(before.name!==after.name)fields.push({name:'Name',value:`${before.name} → ${after.name}`});
    if(before.topic!==after.topic)fields.push({name:'Topic',value:`${before.topic??'(empty)'} → ${after.topic??'(empty)'}`});
    if(before.nsfw!==after.nsfw)fields.push({name:'Age restricted',value:`${before.nsfw} → ${after.nsfw}`});
    if(!fields.length)return;
    logEvent(store,after.guild,'Channel updated',fields).catch(e=>console.error('Log channel update:',e.code??e.name));
  });
  client.on(Events.GuildRoleCreate,role=>logEvent(store,role.guild,'Role created',[{name:'Role',value:`${role.name} (${role.id})`,inline:true}]).catch(e=>console.error('Log role create:',e.code??e.name)));
  client.on(Events.GuildRoleDelete,role=>logEvent(store,role.guild,'Role deleted',[{name:'Role',value:`${role.name} (${role.id})`,inline:true}]).catch(e=>console.error('Log role delete:',e.code??e.name)));
  client.on(Events.GuildRoleUpdate,(before,after)=>{
    const fields=[];
    if(before.name!==after.name)fields.push({name:'Name',value:`${before.name} → ${after.name}`});
    if(before.hexColor!==after.hexColor)fields.push({name:'Colour',value:`${before.hexColor} → ${after.hexColor}`});
    if(before.hoist!==after.hoist)fields.push({name:'Shown separately',value:`${before.hoist} → ${after.hoist}`});
    if(before.permissions.bitfield!==after.permissions.bitfield)fields.push({name:'Permissions changed',value:'Yes'});
    if(!fields.length)return;
    logEvent(store,after.guild,'Role updated',fields).catch(e=>console.error('Log role update:',e.code??e.name));
  });
  client.on(Events.InteractionCreate,async interaction=>{
    if(!interaction.isChatInputCommand()&&!interaction.isButton())return;
    try{
      if(!interaction.inGuild()){await interaction.reply({content:'Use this in a server.',flags:MessageFlags.Ephemeral});return;}
      const cmd=interaction.isChatInputCommand()?commands.find(c=>c.root?c.name===interaction.commandName:c.group===interaction.commandName&&c.name===interaction.options.getSubcommand()):null;
      if(interaction.isChatInputCommand()&&!cmd){await interaction.reply({content:'This slash command is from an older bot build. An admin must deploy the current files, run `npm run register` in the bot project folder, then restart the bot.',flags:MessageFlags.Ephemeral});return;}
      if(interaction.isChatInputCommand()&&!alwaysAllowed(cmd)&&commandsBlocked(interaction.channel,store.config(interaction.guild.id))){await interaction.reply({content:'Commands are disabled here. Please use a bot-command channel.',flags:MessageFlags.Ephemeral});return;}
      await interaction.deferReply({...(cmd?.private!==false&&(cmd?.private||interaction.isButton())?{flags:MessageFlags.Ephemeral}:{})});
      const args={};if(cmd)for(const o of cmd.options){const value=interaction.options.get(o.name)?.value;if(value!==undefined)args[o.name]=value;}
      const ctx=await makeContext(client,store,interaction,args,true);
      cooldowns.take(`${ctx.guild.id}:${ctx.user.id}:${cmd?cmd.group+'.'+cmd.name:'button'}`,cmd?.cooldown??2000);
      if(cmd){allowed(cmd,ctx.member,ctx.bot,ctx.channel);await cmd.execute(ctx);}else if(!await collectComponent(ctx,interaction)&&!await inviteComponent(ctx,interaction)&&!await arcadeComponent(ctx,interaction)&&!await extraComponent(ctx,interaction))await component(ctx,interaction);
    }catch(e){console.error('Interaction failed:',e.code??e.name);const payload={content:safeError(e),allowedMentions:{parse:[]}};if(interaction.deferred||interaction.replied)await interaction.editReply(payload).catch(()=>{});else await interaction.reply({...payload,flags:MessageFlags.Ephemeral}).catch(()=>{});}
  });
  client.on(Events.MessageCreate,async message=>{
    if(!message.guild||message.author.bot||message.webhookId)return;
    try{
      if(await extraMessage(message,store)||await moderateMessage(message,store))return;
      stickyMessage(message,store);
      const cfg=store.config(message.guild.id);
      if(commandsBlocked(message.channel,cfg)){
        const starts=[cfg.prefix??process.env.PREFIX??'>',...(cfg.prefixes??[]),'.',`<@${client.user.id}>`,`<@!${client.user.id}>`];
        if(!starts.some(p=>p&&message.content.toLowerCase().startsWith(p.toLowerCase()))){
          if(cfg.levels&&message.content.trim().length>=5&&store.awardXp(message.guild.id,message.author.id))await syncLevels(message.member,store);
          await autoChat(message,store);
          return;
        }
        let blocked;
        try{blocked=parsePrefix(message.content,cfg.prefix??process.env.PREFIX??'>',client.user.id,cfg.aliases??{},[...(cfg.prefixes??[]),'.'],name=>store.get(replyKey(message.guild.id,name)));}catch{return;}
        if(!blocked||!alwaysAllowed(blocked.cmd))return;
        const blockedCtx=await makeContext(client,store,message,blocked.args);
        cooldowns.take(`${blockedCtx.guild.id}:${blockedCtx.user.id}:${blocked.cmd.group}.${blocked.cmd.name}`,blocked.cmd.cooldown??2000);
        allowed(blocked.cmd,blockedCtx.member,blockedCtx.bot,blockedCtx.channel);await blocked.cmd.execute(blockedCtx);
        return;
      }
      let parsed;
      try{parsed=parsePrefix(message.content,cfg.prefix??process.env.PREFIX??'>',client.user.id,cfg.aliases??{},[...(cfg.prefixes??[]),'.'],name=>store.get(replyKey(message.guild.id,name)));}catch(e){if(await autoChat(message,store))return;throw e;}
      if(!parsed){if(cfg.levels&&message.content.trim().length>=5&&store.awardXp(message.guild.id,message.author.id))await syncLevels(message.member,store);await autoChat(message,store);return;}
      const ctx=await makeContext(client,store,message,parsed.args);
      cooldowns.take(`${ctx.guild.id}:${ctx.user.id}:${parsed.cmd.group}.${parsed.cmd.name}`,parsed.cmd.cooldown??2000);
      allowed(parsed.cmd,ctx.member,ctx.bot,ctx.channel);await parsed.cmd.execute(ctx);
    }catch(e){console.error('Message command failed:',e.code??e.name);await message.channel.send({content:safeError(e),allowedMentions:{parse:[]}}).catch(()=>{});}
  });
  let ticking=false;
  intervals.push(setInterval(async()=>{if(!client.isReady()||ticking)return;ticking=true;try{await tick(client,store);await extraTick(client,store);await stickyTick(client,store);await inviteTick(client,store);}catch(e){console.error('Background task:',e.code??e.name);}finally{ticking=false;}},15000));
  let counting=false;
  intervals.push(setInterval(async()=>{if(!client.isReady()||counting)return;counting=true;try{await counterTick(client,store);}finally{counting=false;}},30000));
  intervals.push(setInterval(()=>cooldowns.sweep(),60000));
  intervals.push(setInterval(()=>{for(const guild of client.guilds.cache.values())takeSnapshot(guild,store).catch(e=>console.error('Recovery snapshot:',e.code??e.name));},600000));
  let stopped=false;
  const stop=()=>{if(stopped)return;stopped=true;for(const timer of intervals)clearInterval(timer);health?.close();client.destroy();store.close();};
  if(process.env.PORT){const port=Number(process.env.PORT);if(!Number.isInteger(port)||port<1||port>65535){stop();throw new Error('PORT must be 1–65535.');}health=healthServer(client,port);health.on('error',e=>{console.error('Health server failed:',e.code);stop();process.exitCode=1;});}
  process.once('SIGINT',()=>{stop();process.exit(0);});process.once('SIGTERM',()=>{stop();process.exit(0);});
  try{await client.login(token);}catch{stop();throw new Error('Discord login failed. Check the bot token and enabled gateway intents.');}
  return {client,store,stop};
}
