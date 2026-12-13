// Applies the CORE Hub patches to the runtime body: event logging, and
// command blocking that still lets moderation and setup commands through.
const swaps = [
  [
    "import {commandsBlocked,replyKey} from './prefix-plus.js';",
    "import {commandsBlocked,alwaysAllowed,replyKey} from './prefix-plus.js';\nimport {attachLogs} from './eventlog.js';"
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
    "        const starts=[cfg.prefix??process.env.PREFIX??'>',...(cfg.prefixes??[]),`<@${client.user.id}>`,`<@!${client.user.id}>`];\n        if(!starts.some(p=>p&&message.content.startsWith(p))){\n          if(cfg.levels&&message.content.trim().length>=5&&store.awardXp(message.guild.id,message.author.id))await syncLevels(message.member,store);\n          await autoChat(message,store);\n        }\n        return;",
    "        const starts=[cfg.prefix??process.env.PREFIX??'>',...(cfg.prefixes??[]),'.','FGx',`<@${client.user.id}>`,`<@!${client.user.id}>`];\n        if(!starts.some(p=>p&&message.content.toLowerCase().startsWith(p.toLowerCase()))){\n          if(cfg.levels&&message.content.trim().length>=5&&store.awardXp(message.guild.id,message.author.id))await syncLevels(message.member,store);\n          await autoChat(message,store);\n          return;\n        }\n        let blocked;\n        try{blocked=parsePrefix(message.content,cfg.prefix??process.env.PREFIX??'>',client.user.id,cfg.aliases??{},[...(cfg.prefixes??[]),'.','FGx'],name=>store.get(replyKey(message.guild.id,name)));}catch{return;}\n        if(!blocked||!alwaysAllowed(blocked.cmd))return;\n        const blockedCtx=await makeContext(client,store,message,blocked.args);\n        cooldowns.take(`${blockedCtx.guild.id}:${blockedCtx.user.id}:${blocked.cmd.group}.${blocked.cmd.name}`,blocked.cmd.cooldown??2000);\n        allowed(blocked.cmd,blockedCtx.member,blockedCtx.bot,blockedCtx.channel);await blocked.cmd.execute(blockedCtx);\n        return;"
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
  const anchor = '  client.on(Events.InteractionCreate,';
  if (!out.includes(anchor)) throw new Error('Runtime patch failed; no command handler.');
  return out.replace(anchor, listeners + anchor);
}
