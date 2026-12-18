// Applies the CORE Hub patches to the runtime body: event logging, command
// blocking that still lets moderation and setup commands through, roster
// blocks, and the endless quiz button handler.
const blockedReply="'You are blocked from using commands.'+(denied.reason?' Reason: '+denied.reason:'')";
const swaps = [
  [
    "import {commandsBlocked,replyKey} from './prefix-plus.js';",
    "import {commandsBlocked,alwaysAllowed,replyKey} from './prefix-plus.js';\nimport {attachLogs} from './eventlog.js';\nimport {rosterDenied} from './roster.js';\nimport {gameplusComponent} from './gameplus.js';"
  ],
  [
    "import { Client, GatewayIntentBits as I, Options, Events, MessageFlags } from 'discord.js';",
    "import { Client, GatewayIntentBits as I, Options, Events, MessageFlags, Partials } from 'discord.js';"
  ],
  [
    "allowedMentions:{parse:[],repliedUser:false},\n    makeCache:",
    "allowedMentions:{parse:[],repliedUser:false},\n    partials:[Partials.Message],\n    makeCache:"
  ],
  ["MessageManager:25,", "MessageManager:100,"],
  ["messages:{interval:300,lifetime:600}", "messages:{interval:300,lifetime:1800}"],
  [
    "commandsBlocked(interaction.channel,store.config(interaction.guild.id))&&!(cmd?.group==='setup'&&cmd?.name==='commandchannels')",
    "!alwaysAllowed(cmd)&&commandsBlocked(interaction.channel,store.config(interaction.guild.id))"
  ],
  [
    "      const ctx=await makeContext(client,store,interaction,args,true);\n      cooldowns.take(",
    "      const ctx=await makeContext(client,store,interaction,args,true);\n      if(cmd){const denied=rosterDenied(store,ctx.member,ctx.guild,cmd);if(denied){await interaction.editReply({content:" + blockedReply + ",allowedMentions:{parse:[]}});return;}}\n      cooldowns.take("
  ],
  [
    "!await extraComponent(ctx,interaction))await component(ctx,interaction);",
    "!await extraComponent(ctx,interaction)&&!await gameplusComponent(ctx,interaction))await component(ctx,interaction);"
  ],
  [
    "console.error('Interaction failed:',e.code??e.name);",
    "console.error('Interaction failed:',e.code??e.message??e.name);"
  ],
  [
    "        const starts=[cfg.prefix??process.env.PREFIX??'>',...(cfg.prefixes??[]),`<@${client.user.id}>`,`<@!${client.user.id}>`];\n        if(!starts.some(p=>p&&message.content.startsWith(p))){\n          if(cfg.levels&&message.content.trim().length>=5&&store.awardXp(message.guild.id,message.author.id))await syncLevels(message.member,store);\n          await autoChat(message,store);\n        }\n        return;",
    "        const starts=[cfg.prefix??process.env.PREFIX??'>',...(cfg.prefixes??[]),'.','FGx',`<@${client.user.id}>`,`<@!${client.user.id}>`];\n        if(!starts.some(p=>p&&message.content.toLowerCase().startsWith(p.toLowerCase()))){\n          if(cfg.levels&&message.content.trim().length>=5&&store.awardXp(message.guild.id,message.author.id))await syncLevels(message.member,store);\n          await autoChat(message,store);\n          return;\n        }\n        let blocked;\n        try{blocked=parsePrefix(message.content,cfg.prefix??process.env.PREFIX??'>',client.user.id,cfg.aliases??{},[...(cfg.prefixes??[]),'.','FGx'],name=>store.get(replyKey(message.guild.id,name)));}catch{return;}\n        if(!blocked||!alwaysAllowed(blocked.cmd))return;\n        const blockedCtx=await makeContext(client,store,message,blocked.args);\n        {const denied=rosterDenied(store,blockedCtx.member,blockedCtx.guild,blocked.cmd);if(denied){await message.channel.send({content:" + blockedReply + ",allowedMentions:{parse:[]}});return;}}\n        cooldowns.take(`${blockedCtx.guild.id}:${blockedCtx.user.id}:${blocked.cmd.group}.${blocked.cmd.name}`,blocked.cmd.cooldown??2000);\n        allowed(blocked.cmd,blockedCtx.member,blockedCtx.bot,blockedCtx.channel);await blocked.cmd.execute(blockedCtx);\n        return;"
  ],
  [
    "      const ctx=await makeContext(client,store,message,parsed.args);\n      cooldowns.take(",
    "      const ctx=await makeContext(client,store,message,parsed.args);\n      {const denied=rosterDenied(store,ctx.member,ctx.guild,parsed.cmd);if(denied){await message.channel.send({content:" + blockedReply + ",allowedMentions:{parse:[]}});return;}}\n      cooldowns.take("
  ],
  [
    "cfg.aliases??{},cfg.prefixes??[],name=>store.get(replyKey(message.guild.id,name))",
    "cfg.aliases??{},[...(cfg.prefixes??[]),'FGx'],name=>store.get(replyKey(message.guild.id,name))"
  ],
  [
    "console.error('Message command failed:',e.code??e.name);",
    "console.error('Message command failed:',e.code??e.message??e.name);"
  ]
];
const listeners="  attachLogs(client,store);";
export function patchRuntime(source) {
  let out = source;
  for (const [from, to] of swaps) {
    if (!out.includes(from)) throw new Error(`Runtime patch failed; could not find: ${from.slice(0, 60)}`);
    out = out.replace(from, to);
  }
  out = out.replaceAll(',e.code??e.name);', ',e.code??e.message??e.name);');
  const anchor = '  client.on(Events.InteractionCreate,';
  if (!out.includes(anchor)) throw new Error('Runtime patch failed; no command handler.');
  return out.replace(anchor, listeners + anchor);
}
