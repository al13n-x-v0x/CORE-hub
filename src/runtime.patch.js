// Applies the CORE Hub patches to the runtime body: event logging, command
// blocking that still lets moderation and setup commands through, roster
// penalties with appeal buttons and the endless quiz button handler.
const swaps = [
  [
    "import {commandsBlocked,replyKey} from './prefix-plus.js';",
    "import {commandsBlocked,alwaysAllowed,replyKey} from './prefix-plus.js';\nimport {appendFileSync} from 'node:fs';\nimport {attachLogs} from './eventlog.js';\nimport {rosterDenied,penaltyReply,penaltyComponent,rosterTick} from './roster.js';\nimport {gameplusComponent} from './gameplus.js';"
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
    "    if(!interaction.isChatInputCommand()&&!interaction.isButton())return;",
    "    if(!interaction.isChatInputCommand()&&!interaction.isButton()&&!interaction.isModalSubmit())return;"
  ],
  [
    "      await interaction.deferReply({...(cmd?.private!==false&&(cmd?.private||interaction.isButton())?{flags:MessageFlags.Ephemeral}:{})});",
    "      if(interaction.isButton()&&interaction.customId.startsWith('penalty:appeal:')){const preCtx=await makeContext(client,store,interaction,{},true);if(await penaltyComponent(preCtx,interaction))return;}\n      await interaction.deferReply({...(cmd?.private!==false&&(cmd?.private||interaction.isButton()||interaction.isModalSubmit())?{flags:MessageFlags.Ephemeral}:{})});"
  ],
  [
    "else if(!await collectComponent(ctx,interaction)&&",
    "else if(!await penaltyComponent(ctx,interaction)&&!await collectComponent(ctx,interaction)&&"
  ],
  [
    "await tick(client,store);await extraTick(client,store);await stickyTick(client,store);await inviteTick(client,store);",
    "await tick(client,store);await extraTick(client,store);await stickyTick(client,store);await inviteTick(client,store);await rosterTick(client,store);"
  ],
  [
    "commandsBlocked(interaction.channel,store.config(interaction.guild.id))&&!(cmd?.group==='setup'&&cmd?.name==='commandchannels')",
    "!alwaysAllowed(cmd)&&commandsBlocked(interaction.channel,store.config(interaction.guild.id))"
  ],
  [
    "      const ctx=await makeContext(client,store,interaction,args,true);\n      cooldowns.take(",
    "      const ctx=await makeContext(client,store,interaction,args,true);\n      if(cmd){const denied=rosterDenied(store,ctx.member,ctx.guild,cmd);if(denied){await interaction.editReply(penaltyReply(denied));return;}}\n      cooldowns.take("
  ],
  [
    "!await extraComponent(ctx,interaction))await component(ctx,interaction);",
    "!await extraComponent(ctx,interaction)&&!await gameplusComponent(ctx,interaction))await component(ctx,interaction);"
  ],
  [
    "console.error('Interaction failed:',e.code??e.name);",
    "try{appendFileSync('./template-error.log',`[runtime ${new Date().toISOString()}] interaction failed\\n${e?.stack??e}\\n\\n`)}catch{}\nconsole.error('Interaction failed:',e.stack??e.code??e.message??e.name);"
  ],
  [
    "        const starts=[cfg.prefix??process.env.PREFIX??'>',...(cfg.prefixes??[]),`<@${client.user.id}>`,`<@!${client.user.id}>`];\n        if(!starts.some(p=>p&&message.content.startsWith(p))){\n          if(cfg.levels&&message.content.trim().length>=5&&store.awardXp(message.guild.id,message.author.id))await syncLevels(message.member,store);\n          await autoChat(message,store);\n        }\n        return;",
    "        const starts=[cfg.prefix??process.env.PREFIX??'>',...(cfg.prefixes??[]),'.','FGx',`<@${client.user.id}>`,`<@!${client.user.id}>`];\n        if(!starts.some(p=>p&&message.content.toLowerCase().startsWith(p.toLowerCase()))){\n          if(cfg.levels&&message.content.trim().length>=5&&store.awardXp(message.guild.id,message.author.id))await syncLevels(message.member,store);\n          await autoChat(message,store);\n          return;\n        }\n        let blocked;\n        try{blocked=parsePrefix(message.content,cfg.prefix??process.env.PREFIX??'>',client.user.id,cfg.aliases??{},[...(cfg.prefixes??[]),'.','FGx'],name=>store.get(replyKey(message.guild.id,name)));}catch{return;}\n        if(!blocked||!alwaysAllowed(blocked.cmd))return;\n        const blockedCtx=await makeContext(client,store,message,blocked.args);\n        {const denied=rosterDenied(store,blockedCtx.member,blockedCtx.guild,blocked.cmd);if(denied){await message.channel.send(penaltyReply(denied));return;}}\n        cooldowns.take(`${blockedCtx.guild.id}:${blockedCtx.user.id}:${blocked.cmd.group}.${blocked.cmd.name}`,blocked.cmd.cooldown??2000);\n        allowed(blocked.cmd,blockedCtx.member,blockedCtx.bot,blockedCtx.channel);await blocked.cmd.execute(blockedCtx);\n        return;"
  ],
  [
    "      const ctx=await makeContext(client,store,message,parsed.args);\n      cooldowns.take(",
    "      const ctx=await makeContext(client,store,message,parsed.args);\n      {const denied=rosterDenied(store,ctx.member,ctx.guild,parsed.cmd);if(denied){await message.channel.send(penaltyReply(denied));return;}}\n      cooldowns.take("
  ],
  [
    "cfg.aliases??{},cfg.prefixes??[],name=>store.get(replyKey(message.guild.id,name))",
    "cfg.aliases??{},[...(cfg.prefixes??[]),'FGx'],name=>store.get(replyKey(message.guild.id,name))"
  ],
  [
    "console.error('Message command failed:',e.code??e.name);",
    "console.error('Message command failed:',e.code??e.message??e.name);"
  ],
  [
    "      let parsed;\n      try{parsed=parsePrefix(",
    "      if(message.content.trimStart().startsWith('??'))return;\n      let parsed;\n      try{parsed=parsePrefix("
  ],
  [
    "console.error('Message command failed:',e.code??e.message??e.name);await message.channel.send({content:safeError(e),allowedMentions:{parse:[]}}).catch(()=>{});",
    "console.error('Message command failed:',e.code??e.message??e.name);if(!String(e?.message??'').startsWith('Unknown command'))await message.channel.send({content:safeError(e),allowedMentions:{parse:[]}}).catch(()=>{});"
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
