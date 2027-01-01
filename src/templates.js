import { ChannelType } from 'discord.js';
import { appendFileSync } from 'node:fs';
import { command as c, str } from './registry.js';
import { embed } from './ui.js';

let stage = 'start';
function logTemplateError(e) {
  try { appendFileSync('./template-error.log', `[${new Date().toISOString()}] stage=${stage}\n${e?.stack ?? e}\n\n`); } catch {}
}

// Server blueprints. Role: [name, hex color, hoisted staff role].
// Category: name, voice (true for voice channels), private (staff only), channels.
const TEMPLATES = {
  the_watcher: {
    label: 'The Watcher',
    roles: [
      ['👁️ The Director', '#B80F0A', true],
      ['Lead Architect', '#8A0303', true],
      ['Builder / Scripter', '#6E1A1A', true],
      ['Sound / VFX Designer', '#5C2222', true],
      ['Head Moderator', '#D8D6D0', true],
      ['Night Watch (Mod)', '#8E929B', true],
      ['Trial Watcher', '#5A5D66', true],
      ['Early Subject', '#E63946'],
      ['Alpha Tester', '#FF6B6B'],
      ['Content Creator', '#C77DFF'],
      ['Server Booster', '#F47FFF'],
      ['Survivor', '#4A4E57'],
      ['Unverified', '#2B2D33'],
      ['Sneak Peeks Ping', '#3A3D45'],
      ['Playtest Ping', '#3A3D45'],
      ['Lore Drop Ping', '#3A3D45']
    ],
    categories: [
      { name: '00-welcome', channels: ['📜┃rules', '✅┃verify', '🎭┃roles', '🔗┃socials-and-links'] },
      { name: '01-archives', channels: ['📢┃announcements', '👁️┃sneak-peeks', '🛠️┃dev-log', '🕯️┃lore-files', '📅┃release-countdown'] },
      { name: '02-the-hallway', channels: ['💬┃general', '🕵️┃theories-and-lore', '📸┃media', '🤖┃bot-commands', '💡┃suggestions'] },
      { name: '03-playtesting', channels: ['🧪┃test-announcements', '🐛┃bug-reports', '📝┃feedback'] },
      { name: '04-voice', voice: true, channels: ['🔊┃Lobby', '🔊┃Co-op Squad 1', '🔊┃Co-op Squad 2', '🔒┃AFK / Static'] },
      { name: '05-staff', private: true, channels: ['🛡️┃staff-chat', '📋┃mod-logs', '🎫┃tickets', '💻┃dev-sync'] }
    ]
  },
  sigilfall: {
    label: 'Sigilfall',
    roles: [
      ['⚡ Grand Sovereign', '#FFB703', true],
      ['Lead Developer', '#FB8500', true],
      ['Scripter / VFX / UI', '#00E5FF', true],
      ['Head Admin', '#E63946', true],
      ['Moderator', '#4CC9F0', true],
      ['Trade Middleman', '#2EC4B6', true],
      ['Trial Mod', '#8ECAE6', true],
      ['Mythic [1/1M+]', '#FF006E'],
      ['Celestial [1/100K+]', '#FFB703'],
      ['Legendary [1/10K+]', '#9B5DE5'],
      ['Epic [1/1K+]', '#00BBF9'],
      ['Rare', '#00F5D4'],
      ['Pre-Release OG', '#FFD166'],
      ['Beta Tester', '#06D6A0'],
      ['Content Creator', '#F72585'],
      ['Booster', '#F47FFF'],
      ['Seeker', '#8D99AE'],
      ['Update Pings', '#2B2D42'],
      ['Codes Pings', '#2B2D42'],
      ['Giveaway Pings', '#2B2D42'],
      ['Event / Boss Pings', '#2B2D42']
    ],
    categories: [
      { name: 'start-here', channels: ['📜┃rules', '✅┃verify', '🎭┃self-roles', '🎟️┃redeem-codes', '❓┃faq'] },
      { name: 'updates-hype', channels: ['📢┃announcements', '👀┃sneak-peeks', '📜┃changelogs', '🎉┃giveaways', '🗳️┃polls'] },
      { name: 'community', channels: ['💬┃general', '✨┃rng-flex', '📸┃screenshots-clips', '❓┃help-and-builds', '🤖┃bot-commands', '💡┃suggestions'] },
      { name: 'trading-clans', channels: ['🤝┃trading', '📊┃value-list', '🛡️┃middleman-request', '⚔️┃clan-recruitment', '👑┃boss-raids'] },
      { name: 'testing', channels: ['🐛┃bug-reports', '⚖️┃balancing-feedback'] },
      { name: 'voice', voice: true, channels: ['🔊┃General VC', '🔊┃Grinding Squad 1', '🔊┃Grinding Squad 2', '🔊┃Boss Raid VC'] },
      { name: 'staff', private: true, channels: ['🛡️┃staff-chat', '📋┃mod-logs', '🎫┃tickets', '🚨┃scam-reports'] }
    ]
  },
  scrap_for_space: {
    label: 'Scrap for Space',
    roles: [
      ['🚀 Mission Commander', '#19FF78', true],
      ['Chief Engineer', '#00F0FF', true],
      ['Systems Dev', '#00B4D8', true],
      ['Station Security', '#FF9F1C', true],
      ['Flight Officer', '#FFD166', true],
      ['Cadet Mod', '#8ECAE6', true],
      ['Void Veteran', '#F72585'],
      ['Master Salvager', '#19FF78'],
      ['Pilot', '#4CC9F0'],
      ['Scrapper', '#94A3B8'],
      ['Founding Crew', '#FFB703'],
      ['Alpha Crew (Tester)', '#06D6A0'],
      ['Content Creator', '#C77DFF'],
      ['Hyperdrive Booster', '#F47FFF'],
      ['Patch Notes Ping', '#1E293B'],
      ['Devlog Ping', '#1E293B'],
      ['Crew Event Ping', '#1E293B']
    ],
    categories: [
      { name: 'airlock', channels: ['📜┃protocol-rules', '✅┃clearance-verify', '🎭┃loadout-roles', '🛰️┃links'] },
      { name: 'mission-control', channels: ['📢┃transmissions', '📡┃dev-logs', '👀┃ship-previews', '🔧┃patch-notes', '🗺️┃roadmap'] },
      { name: 'the-hangar', channels: ['💬┃general-comms', '🛸┃ship-builds-flex', '📸┃media', '🤖┃terminal-commands', '💡┃tech-suggestions'] },
      { name: 'salvage-ops', channels: ['🤝┃looking-for-crew', '🔄┃scrap-trading', '🐛┃bug-telemetry', '📝┃balance-feedback'] },
      { name: 'comms-channels', voice: true, channels: ['🔊┃Bridge', '🔊┃Salvage Crew Alpha', '🔊┃Salvage Crew Beta', '🔇┃Cryo Sleep (AFK)'] },
      { name: 'command-deck', private: true, channels: ['🛡️┃command-chat', '📋┃audit-logs', '🎫┃support-tickets', '💻┃dev-workbench'] }
    ]
  }
};

// Turn a blueprint channel name like "🕯️┃lore-files" into a valid Discord name
// like "🕯️-lore-files".
function channelName(raw) {
  const lead = raw.match(/^[^\p{L}\p{N}]+/u);
  const emoji = (lead ? lead[0] : '').replace(/[\u2500-\u257F\s]+$/u, '');
  const rest = raw.slice(lead ? lead[0].length : 0).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${emoji}${rest ? '-' + rest : ''}`.replace(/^-+/, '').slice(0, 100) || 'channel';
}

async function applyTemplate(ctx, key) {
  const tpl = TEMPLATES[key], guild = ctx.guild;
  const reason = `Template ${tpl.label} by ${ctx.user.tag ?? ctx.user.id}`;
  stage = 'roles.fetch'; await guild.roles.fetch();
  stage = 'channels.fetch'; await guild.channels.fetch();

  let rolesMade = 0, rolesKept = 0;
  const staffRoles = [];
  for (const [name, color, hoist] of tpl.roles) {
    let role = guild.roles.cache.find(r => r.name === name);
    if (role) rolesKept++;
    else {
      stage = 'role.create:' + name;
      role = await guild.roles.create({
        name,
        color: parseInt(color.replace('#', ''), 16),
        hoist: !!hoist,
        mentionable: false,
        reason
      });
      rolesMade++;
    }
    if (hoist) staffRoles.push(role);
  }

  let catsMade = 0, chMade = 0, chKept = 0;
  for (const def of tpl.categories) {
    let cat = guild.channels.cache.find(ch => ch.type === ChannelType.GuildCategory && ch.name === def.name);
    if (!cat) {
      stage = 'category.create:' + def.name;
      cat = await guild.channels.create({ name: def.name, type: ChannelType.GuildCategory, reason });
      catsMade++;
    }
    if (def.private) {
      stage = 'category.overwrite:' + def.name;
      await cat.permissionOverwrites.edit(guild.id, { ViewChannel: false }, { reason }).catch(() => {});
      for (const role of staffRoles) await cat.permissionOverwrites.edit(role, { ViewChannel: true }, { reason }).catch(() => {});
    }
    for (const raw of def.channels) {
      const name = channelName(raw);
      const exists = guild.channels.cache.find(ch => ch.parentId === cat.id && ch.name === name)
        ?? guild.channels.cache.find(ch => ch.name === name && ch.type !== ChannelType.GuildCategory);
      if (exists) { chKept++; continue; }
      stage = 'channel.create:' + name;
      const ch = await guild.channels.create({
        name,
        type: def.voice ? ChannelType.GuildVoice : ChannelType.GuildText,
        parent: cat.id,
        reason
      });
      if (def.private) await ch.lockPermissions().catch(() => {});
      chMade++;
    }
  }

  return [
    `Roles: ${rolesMade} created, ${rolesKept} already existed.`,
    `Categories: ${catsMade} created.`,
    `Channels: ${chMade} created, ${chKept} already existed.`,
    '',
    'New roles have no extra permissions. Give admin or mod permissions by hand.',
    'The staff category is hidden from @everyone and visible only to hoisted staff roles.'
  ];
}

c('template', 'create', 'Create roles, categories and channels from a server template', [
  str('template', 'Server template to build', true, { choices: Object.keys(TEMPLATES) })
], async ctx => {
  try {
    stage = 'lookup';
    const key = ctx.args.template, tpl = TEMPLATES[key];
    if (!tpl) throw new Error('Choose: ' + Object.keys(TEMPLATES).join(', ') + '.');
    const lines = await applyTemplate(ctx, key);
    stage = 'reply';
    await ctx.reply({ embeds: [embed(`Template · ${tpl.label}`, lines.join('\n'))] });
  } catch (e) { logTemplateError(e); throw e; }
}, { permission: 'ManageGuild', private: true, botPermissions: ['ManageRoles', 'ManageChannels'] });
