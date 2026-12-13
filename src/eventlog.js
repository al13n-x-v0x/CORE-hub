import { AuditLogEvent, Events } from 'discord.js';
import { embed } from './ui.js';

const cut = (value, max = 1024) => {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

export function logChannel(store, guild) {
  const id = store.config(guild.id)?.logs;
  if (!id) return null;
  const channel = guild.channels.cache.get(id) ?? null;
  return channel?.isTextBased() ? channel : null;
}

export async function logEvent(store, guild, title, fields = []) {
  const channel = logChannel(store, guild);
  if (!channel) return;
  const clean = fields
    .map(field => ({ name: field.name, value: cut(field.value), inline: !!field.inline }))
    .filter(field => field.value)
    .slice(0, 25);
  const card = embed(title, clean.length ? String.fromCharCode(0x200b) : 'No details.');
  if (clean.length) card.addFields(clean);
  await channel.send({ embeds: [card], allowedMentions: { parse: [] } }).catch(() => {});
}

export async function deletedBy(guild, channelId, messageId) {
  try {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MessageDelete, limit: 6 });
    const entry = logs.entries.find(item => item.target?.id === messageId && (!item.extra?.channel?.id || item.extra.channel.id === channelId));
    return entry?.executor ? `<@${entry.executor.id}> (${entry.executor.tag ?? entry.executor.username})` : null;
  } catch {
    return null;
  }
}

export function attachLogs(client,store){
  client.on(Events.MessageUpdate,async(before,after)=>{
    if(!after.guildId||after.author?.bot)return;
    const oldText=before.content??'',newText=after.content??'';
    if(oldText===newText)return;
    await logEvent(store,after.guild,'Message edited',[
      {name:'Author',value:`<@${after.author?.id??'0'}> (${after.author?.tag??'unknown'})`,inline:true},
      {name:'Channel',value:`<#${after.channelId}>`,inline:true},
      {name:'Before',value:oldText||'(empty)'},
      {name:'After',value:newText||'(empty)'},
      {name:'Message',value:`[Jump to message](${after.url})`}
    ]).catch(e=>console.error('Log edit:',e.code??e.name));
  });
  client.on(Events.MessageDelete,async message=>{
    if(!message.guildId)return;
    const guild=message.guild??client.guilds.cache.get(message.guildId);if(!guild)return;
    if(message.author?.bot)return;
    try{
      const by=await deletedBy(guild,message.channelId,message.id);
      const files=message.attachments?.size?[...message.attachments.values()].map(a=>`${a.name} (${Math.max(1,Math.round((a.size??0)/1024))} KB) ${a.url}`).join(String.fromCharCode(10)):null;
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
      {name:'Messages',value:rows.join(String.fromCharCode(10))||'(no text)'}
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
    if(!fields.length)return;
    logEvent(store,after.guild,'Channel updated',fields).catch(e=>console.error('Log channel update:',e.code??e.name));
  });
  client.on(Events.GuildRoleCreate,role=>logEvent(store,role.guild,'Role created',[{name:'Role',value:`${role.name} (${role.id})`,inline:true}]).catch(e=>console.error('Log role create:',e.code??e.name)));
  client.on(Events.GuildRoleDelete,role=>logEvent(store,role.guild,'Role deleted',[{name:'Role',value:`${role.name} (${role.id})`,inline:true}]).catch(e=>console.error('Log role delete:',e.code??e.name)));
  client.on(Events.GuildRoleUpdate,(before,after)=>{
    const fields=[];
    if(before.name!==after.name)fields.push({name:'Name',value:`${before.name} → ${after.name}`});
    if(before.hexColor!==after.hexColor)fields.push({name:'Colour',value:`${before.hexColor} → ${after.hexColor}`});
    if(before.permissions.bitfield!==after.permissions.bitfield)fields.push({name:'Permissions changed',value:'Yes'});
    if(!fields.length)return;
    logEvent(store,after.guild,'Role updated',fields).catch(e=>console.error('Log role update:',e.code??e.name));
  });
}
