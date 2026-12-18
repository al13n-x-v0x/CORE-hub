import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ModalBuilder,TextInputBuilder,TextInputStyle,PermissionFlagsBits as P} from 'discord.js';
import {command as c,str,user,integer,channel} from './registry.js';
import {embed,textChannel} from './ui.js';
import {logEvent} from './eventlog.js';

export const norm = s => String(s ?? '').toLowerCase().replace(/^[@#]+/, '').replace(/\s+/g, ' ').trim();
export const slug = s => norm(s).replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'player';
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const blockKey = (guildId, player) => `rosterblock:${guildId}:${slug(player)}`;
const ratingKey = (guildId, player) => `rosterrating:${guildId}:${slug(player)}`;
const DURATIONS = {'1h': 3600000, '6h': 21600000, '1d': 86400000, '7d': 604800000, '30d': 2592000000};
const DURATION_CHOICES = [...Object.keys(DURATIONS), 'permanent'];
const untilFor = duration => DURATIONS[duration] ? Date.now() + DURATIONS[duration] : null;
const APPEAL_BLOCK_MS = 7 * 86400000;

export function canManage(member, cfg) {
  const perms = member?.permissions;
  if ([P.Administrator, P.ManageGuild, P.ModerateMembers, P.BanMembers, P.KickMembers, P.ManageMessages].some(p => perms?.has?.(p))) return true;
  const staff = new Set(cfg?.rosterStaffRoles ?? []);
  if (!staff.size) return false;
  const roles = member?.roles?.cache;
  if (!roles) return false;
  for (const id of roles.keys?.() ?? []) if (staff.has(id)) return true;
  return false;
}

export function isProtected(member, cfg) {
  const list = cfg?.rosterProtectedRoles ?? [];
  return list.length > 0 && list.some(id => member?.roles?.cache?.has?.(id));
}

export const penaltyActive = record => !!record && (!record.until || record.until > Date.now());
export function penaltyLeft(record) {
  if (!record?.until) return 'Permanent';
  const ms = record.until - Date.now();
  if (ms <= 0) return 'Expired';
  const mins = Math.ceil(ms / 60000);
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
  const hours = Math.ceil(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.ceil(hours / 24);
  return `${days} day${days === 1 ? '' : 's'}`;
}
const penaltyKey = (guildId, kind, id) => kind === 'v' ? `vcmute:${guildId}:${id}` : `rosterblock:${guildId}:${id}`;
const penaltyLabel = kind => kind === 'v' ? 'VC Mute' : 'Roster Penalty';
const appealKeyFor = (guildId, kind, id) => `penaltyappeal:${guildId}:${kind}:${id}`;

function penaltyButtons(kind, id) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`penalty:appeal:${kind}:${id}`).setLabel('Appeal').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`penalty:info:${kind}:${id}`).setLabel('Penalty Info').setStyle(ButtonStyle.Secondary)
  );
}

export function penaltyReply(denied) {
  const parts = ['You have a roster penalty. You cannot use bot commands.'];
  if (denied.reason) parts.push(`Reason: ${denied.reason}`);
  if (denied.until) parts.push(`Time left: ${penaltyActive(denied) ? penaltyLeft(denied) : 'expired'}.`);
  parts.push('Press Appeal to ask the staff to review it.');
  return {content: parts.join(' '), components: [penaltyButtons('r', slug(denied.player))], allowedMentions: {parse: []}};
}

export function findBlock(store, member, guildId) {
  if (!member || member.user?.bot) return null;
  const cfg = store.config(guildId);
  const entries = store.list(`rosterblock:${guildId}:`);
  if (!entries.length) return null;
  if (isProtected(member, cfg)) return null;
  const byId = entries.find(e => penaltyActive(e.value) && e.value?.userId && e.value.userId === member.id);
  if (byId) return byId.value;
  const names = new Set([member.user?.username, member.user?.globalName, member.displayName, member.nickname].filter(Boolean).map(norm));
  const byName = entries.find(e => penaltyActive(e.value) && names.has(norm(e.value?.player)));
  return byName ? byName.value : null;
}

export function rosterDenied(store, member, guild, cmd) {
  if (!member || member.user?.bot || !guild) return null;
  const cfg = store.config(guild.id);
  if (cmd && cmd.group === 'roster' && canManage(member, cfg)) return null;
  return findBlock(store, member, guild.id);
}

export async function rosterTick(client, store) {
  const now = Date.now();
  for (const e of store.list('rosterblock:')) {
    if (e.value?.until && e.value.until <= now) {
      store.delete(e.key);
      const parts = e.key.split(':');
      store.delete(`penaltyappeal:${parts[1]}:r:${parts.slice(2).join(':')}`);
    }
  }
  for (const e of store.list('vcmute:')) {
    if (!e.value?.until || e.value.until > now) continue;
    const guild = client.guilds.cache.get(e.value.guildId);
    try {
      const member = guild ? await guild.members.fetch(e.value.userId).catch(() => null) : null;
      if (member?.voice?.muted) await member.voice.setMute(false, 'VC mute penalty ended');
      if (guild) await logEvent(store, guild, 'VC mute penalty ended', [{name: 'Member', value: `<@${e.value.userId}>`, inline: true}]);
    } catch (error) { console.error('VC unmute failed:', error.code ?? error.message ?? error.name); }
    store.delete(e.key);
    store.delete(`penaltyappeal:${e.value.guildId}:v:${e.value.userId}`);
  }
}

export async function penaltyComponent(ctx, interaction) {
  const customId = String(interaction.customId ?? '');
  if (interaction.isModalSubmit()) {
    if (!customId.startsWith('penaltymodal:')) return false;
    const [, kind, id] = customId.split(':');
    const key = penaltyKey(ctx.guild.id, kind, id);
    const record = ctx.store.get(key, null);
    if (!penaltyActive(record)) throw new Error('This penalty was already removed or expired.');
    const explanation = String(interaction.fields.getTextInputValue('explanation') ?? '').slice(0, 500).trim();
    const numKey = `penaltyappealnum:${ctx.guild.id}`;
    const number = (Number(ctx.store.get(numKey, 0)) || 0) + 1;
    ctx.store.set(numKey, number);
    const appeal = {number, kind, id, player: record.player ?? null, by: ctx.user.id, byTag: ctx.user.tag ?? ctx.user.username ?? ctx.user.id, explanation, at: Date.now(), status: 'pending'};
    ctx.store.set(appealKeyFor(ctx.guild.id, kind, id), appeal);
    const cfg = ctx.store.config(ctx.guild.id);
    let target = ctx.channel;
    if (cfg.rosterChannel) target = await ctx.guild.channels.fetch(cfg.rosterChannel).catch(() => null) ?? ctx.channel;
    const label = penaltyLabel(kind);
    const lines = [
      `<@${ctx.user.id}>${appeal.player ? ` (${appeal.player})` : ''} submitted an appeal for their **${label}**.`,
      '',
      `**${label} Details**`,
      `Duration: ${penaltyLeft(record)} · Reason: ${record.reason ?? 'No reason given'} · Issued by: ${record.by ? `<@${record.by}>` : 'unknown'}${record.byTag ? ` (${record.byTag})` : ''}`,
      '',
      "**Player's Explanation**",
      explanation || '(no explanation)',
      '',
      'Staff: click a button below.'
    ];
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`penalty:approve:${kind}:${id}`).setLabel(kind === 'v' ? 'Approve & Unmute User' : 'Approve & Remove Penalty').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`penalty:deny:${kind}:${id}`).setLabel('Deny Appeal').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`penalty:denyblock:${kind}:${id}`).setLabel('Deny & Block Appeals (7d)').setStyle(ButtonStyle.Secondary)
    );
    const msg = await target.send({embeds: [embed(`⚖️ ${label.toUpperCase()} APPEAL #${number} · PENDING REVIEW`, lines.join('\n').slice(0, 4000))], components: [row], allowedMentions: {parse: []}}).catch(() => null);
    if (msg) {
      appeal.messageId = msg.id;
      appeal.channelId = msg.channel.id;
      ctx.store.set(appealKeyFor(ctx.guild.id, kind, id), appeal);
    }
    await logEvent(ctx.store, ctx.guild, 'Penalty appeal sent', [
      {name: 'Appeal', value: `#${number} · ${label}`, inline: true},
      {name: 'Player', value: appeal.player ?? `<@${record.userId ?? 'unknown'}>`, inline: true},
      {name: 'Appealed by', value: `<@${ctx.user.id}>`, inline: true},
      {name: "Player's explanation", value: explanation || '(none)'}
    ]);
    await ctx.reply(msg ? `Your appeal #${number} was sent to the staff.` : 'I cannot post the appeal card. Tell a staff member.');
    return true;
  }
  if (!interaction.isButton()) return false;
  const [prefix, action, kind, ...rest] = customId.split(':');
  if (prefix !== 'penalty' || !['r', 'v'].includes(kind)) return false;
  const id = rest.join(':');
  const key = penaltyKey(ctx.guild.id, kind, id);
  const record = ctx.store.get(key, null);
  const appeal = ctx.store.get(appealKeyFor(ctx.guild.id, kind, id), null);
  if (action === 'appeal') {
    if (!penaltyActive(record)) throw new Error('This penalty was already removed or expired.');
    if (kind === 'r' && record.userId && record.userId !== ctx.user.id) throw new Error('Only the penalized member can send this appeal.');
    if (record.appealBlockedUntil && record.appealBlockedUntil > Date.now()) throw new Error(`Appeals are closed for this penalty. Try again <t:${Math.floor(record.appealBlockedUntil / 1000)}:R>.`);
    if (appeal?.status === 'pending') throw new Error('This penalty already has an appeal waiting for staff review.');
    const modal = new ModalBuilder().setCustomId(`penaltymodal:${kind}:${id}`).setTitle(kind === 'v' ? 'VC mute appeal' : 'Roster penalty appeal').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('explanation').setLabel('Your explanation').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500).setPlaceholder('Explain why staff should remove this penalty.'))
    );
    await interaction.showModal(modal);
    return true;
  }
  if (action === 'info') {
    if (!penaltyActive(record)) throw new Error('This penalty was already removed or expired.');
    const label = penaltyLabel(kind);
    await ctx.reply({embeds: [embed(`${label} info`, [
      `Player: **${record.player ?? `<@${record.userId}>`}**`,
      `Reason: ${record.reason ?? 'No reason given'}`,
      `Issued by: ${record.by ? `<@${record.by}>` : 'unknown'}`,
      `Time left: ${penaltyLeft(record)}`,
      `Appeal: ${appeal ? `#${appeal.number} · ${appeal.status}` : 'not sent'}${record.appealBlockedUntil && record.appealBlockedUntil > Date.now() ? ` · appeals closed until <t:${Math.floor(record.appealBlockedUntil / 1000)}:R>` : ''}`
    ].join('\n'))]});
    return true;
  }
  if (!['approve', 'deny', 'denyblock'].includes(action)) return false;
  if (!canManage(ctx.member, ctx.store.config(ctx.guild.id))) throw new Error('Only roster staff can answer an appeal.');
  if (!penaltyActive(record)) throw new Error('This penalty was already removed or expired.');
  const label = penaltyLabel(kind);
  if (action === 'approve') {
    if (kind === 'v') {
      const member = await ctx.guild.members.fetch(record.userId).catch(() => null);
      if (member?.voice?.muted) await member.voice.setMute(false, `Appeal approved by ${ctx.user.tag ?? ctx.user.id}`).catch(() => { throw new Error('I cannot unmute that member. Check my Mute Members permission.'); });
    }
    ctx.store.delete(key);
    await logEvent(ctx.store, ctx.guild, `${label} appeal approved`, [
      {name: 'Player', value: record.player ?? `<@${record.userId}>`, inline: true},
      {name: 'Appeal', value: `#${appeal?.number ?? '?'}`, inline: true},
      {name: 'Approved by', value: `<@${ctx.user.id}>`}
    ]);
  } else if (action === 'denyblock') {
    record.appealBlockedUntil = Date.now() + APPEAL_BLOCK_MS;
    ctx.store.set(key, record);
  }
  if (appeal) {
    appeal.status = action === 'approve' ? 'approved' : 'denied';
    appeal.closedBy = ctx.user.id;
    appeal.closedAt = Date.now();
    ctx.store.set(appealKeyFor(ctx.guild.id, kind, id), appeal);
  }
  const result = action === 'approve' ? `✅ APPROVED${kind === 'v' ? ' · Unmuted' : ' · Penalty removed'} by <@${ctx.user.id}>` : `❌ DENIED by <@${ctx.user.id}>${action === 'denyblock' ? ' · Appeals blocked for 7 days' : ''}`;
  await interaction.message.edit({embeds: [embed(`⚖️ ${label.toUpperCase()} APPEAL #${appeal?.number ?? '?'} · ${action === 'approve' ? 'APPROVED' : 'DENIED'}`, result)], components: []}).catch(() => {});
  await ctx.reply(action === 'approve' ? `Appeal #${appeal?.number ?? '?'} approved. The penalty is removed.` : `Appeal #${appeal?.number ?? '?'} denied.`);
  return true;
}

export async function fetchRoster(channel, limit = 500) {
  const rows = [];
  let before;
  for (let i = 0; i < Math.ceil(limit / 100); i++) {
    const batch = await channel.messages.fetch({limit: Math.min(100, limit - rows.length), ...(before ? {before} : {})}).catch(() => null);
    if (!batch || !batch.size) break;
    rows.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last().id;
  }
  return rows;
}

export function nameFromMessage(content) {
  const text = String(content ?? '').trim();
  const m = text.match(/^(?:ign|player(?:\s*name)?|roblox(?:\s*(?:user(?:name)?|name))?|user(?:name)?|name)\s*[:\-–—]\s*(.+)$/im);
  if (m) return m[1].split(/\r?\n/)[0].trim().replace(/^[@#]+/, '').slice(0, 60);
  return (text.split(/\r?\n/).map(x => x.trim()).find(Boolean) ?? '').replace(/^[@#]+/, '').slice(0, 60);
}

export async function rosterRows(guild, store) {
  const cfg = store.config(guild.id);
  if (!cfg.rosterChannel) return null;
  const channel = await guild.channels.fetch(cfg.rosterChannel).catch(() => null);
  if (!channel?.isTextBased()) throw new Error('The roster channel is missing. Set it with /setup roster channel.');
  const rows = await fetchRoster(channel);
  return {channel, rows};
}

export async function lookupPlayer(guild, store, player) {
  const data = await rosterRows(guild, store);
  if (!data) return {channel: null, match: null, players: []};
  const {channel, rows} = data;
  const want = norm(player);
  const rx = want ? new RegExp('(^|[^a-z0-9_])' + esc(want) + '([^a-z0-9_]|$)', 'i') : null;
  const names = m => [m.author?.username, m.author?.globalName, m.member?.displayName, m.member?.nickname].filter(Boolean).map(norm);
  const contentHit = rx ? rows.find(m => rx.test(norm(m.content))) : null;
  const authorHit = want ? rows.find(m => names(m).includes(want)) : null;
  const match = contentHit ?? authorHit ?? null;
  const players = rows.filter(m => !m.author?.bot).map(m => ({name: nameFromMessage(m.content) || m.author?.username || 'unknown', author: m.author, member: m.member, created: m.createdTimestamp}));
  return {channel, match, players};
}

const roleOpt = (name, description, required = true) => ({type: 'Role', name, description, required});
const requireManage = ctx => {
  if (!canManage(ctx.member, ctx.store.config(ctx.guild.id))) throw new Error('You need a roster staff role or a moderation permission.');
};

c('setup', 'roster', 'Set the roster channel and the roles that can give or cannot get a penalty', [
  channel('channel', false),
  str('name', 'Roster channel name, if you do not pick a channel', false, {max: 100}),
  str('action', 'Role change: add, remove or reset', false, {choices: ['add', 'remove', 'reset']}),
  roleOpt('exemptrole', 'Role that cannot get a penalty', false),
  roleOpt('staffrole', 'Role that can give, remove and review penalties', false)
], async ctx => {
  const cfg = ctx.store.config(ctx.guild.id), patch = {}, notes = [];
  let id = ctx.args.channel;
  if (!id && ctx.args.name) {
    const wanted = ctx.args.name.trim().replace(/^#/, '').toLowerCase();
    const found = ctx.guild.channels.cache.find(ch => ch.isTextBased?.() && !ch.isThread?.() && ch.name.toLowerCase() === wanted) ?? ctx.guild.channels.cache.find(ch => ch.isTextBased?.() && !ch.isThread?.() && ch.name.toLowerCase().includes(wanted));
    if (!found) throw new Error(`I cannot find a text channel named ${ctx.args.name}.`);
    id = found.id;
  }
  if (id) {
    const ch = await textChannel(ctx, id);
    patch.rosterChannel = ch.id;
    notes.push(`Roster channel set to <#${ch.id}>.`);
  }
  const action = ctx.args.action ?? 'add';
  if (action === 'reset') {
    patch.rosterProtectedRoles = [];
    patch.rosterStaffRoles = [];
    notes.push('Role lists cleared.');
  } else {
    for (const [arg, field, label] of [['exemptrole', 'rosterProtectedRoles', 'cannot get a penalty'], ['staffrole', 'rosterStaffRoles', 'can give, remove and review penalties']]) {
      const roleId = ctx.args[arg];
      if (!roleId) continue;
      const r = await ctx.guild.roles.fetch(roleId).catch(() => null);
      if (!r || r.id === ctx.guild.id) throw new Error('Choose a regular server role.');
      const set = new Set(cfg[field] ?? []);
      if (action === 'remove') { set.delete(r.id); notes.push(`${r.name} no longer ${label}.`); }
      else { set.add(r.id); notes.push(`${r.name} ${label}.`); }
      patch[field] = [...set];
    }
  }
  if (!Object.keys(patch).length) {
    const chText = cfg.rosterChannel ? '<#' + cfg.rosterChannel + '>' : 'not set';
    const exemptText = (cfg.rosterProtectedRoles ?? []).map(id => '<@&' + id + '>').join(', ') || 'no roles';
    const staffText = (cfg.rosterStaffRoles ?? []).map(id => '<@&' + id + '>').join(', ') || 'no roles';
    return ctx.reply({embeds: [embed('Roster settings', ['Roster channel: ' + chText, 'Cannot get a penalty: ' + exemptText, 'Can give and review penalties: ' + staffText, '', 'Set the channel with /setup roster channel:#channel. Then use /roster block player:<name>.'].join('\n'))]});
  }
  ctx.store.configure(ctx.guild.id, patch);
  await ctx.reply(notes.join('\n'));
  await logEvent(ctx.store, ctx.guild, 'Roster settings changed', [
    {name: 'Changed by', value: `<@${ctx.user.id}> (${ctx.user.tag ?? ctx.user.username ?? ctx.user.id})`},
    {name: 'Changes', value: notes.join(' ')}
  ]);
}, {permission: 'ManageGuild', private: true});

c('roster', 'block', 'Give a roster player a command penalty', [
  str('player', 'Player name from the roster channel', true, {max: 60}),
  str('duration', 'Penalty time', false, {choices: DURATION_CHOICES}),
  str('reason', 'Reason for the penalty', false, {max: 300}),
  user('user', false)
], async ctx => {
  requireManage(ctx);
  const cfg = ctx.store.config(ctx.guild.id);
  const player = String(ctx.args.player ?? '').trim();
  if (!player) throw new Error('Enter a player name.');
  let channel = null, found = null;
  if (cfg.rosterChannel) {
    try {
      const data = await lookupPlayer(ctx.guild, ctx.store, player);
      channel = data.channel;
      found = data.match;
    } catch (e) { if (!ctx.args.user) throw e; }
  }
  const userId = ctx.args.user ?? found?.author?.id ?? found?.member?.id ?? null;
  if (userId && userId === ctx.bot.id) throw new Error('I cannot penalize myself.');
  const member = userId ? await ctx.guild.members.fetch(userId).catch(() => null) : null;
  if (member && isProtected(member, cfg)) throw new Error('That member has a role that cannot get a penalty.');
  const now = Date.now();
  const record = {player, userId: userId ?? null, userTag: member?.user?.tag ?? found?.author?.tag ?? null, reason: ctx.args.reason ?? null, by: ctx.user.id, byTag: ctx.user.tag ?? ctx.user.username ?? ctx.user.id, at: now, until: untilFor(ctx.args.duration ?? 'permanent'), messageId: found?.id ?? null};
  ctx.store.set(blockKey(ctx.guild.id, player), record);
  ctx.store.delete(appealKeyFor(ctx.guild.id, 'r', slug(player)));
  const where = found ? `Matched to roster message by <@${userId}>.` : (userId ? `For Discord user <@${userId}>.` : 'No roster message matched; the name is penalized.');
  await ctx.reply({content: `${player} now has a roster penalty (${penaltyLeft(record)}). ${where}${record.reason ? ` Reason: ${record.reason}` : ''}`, components: [penaltyButtons('r', slug(player))], allowedMentions: {parse: []}});
  await logEvent(ctx.store, ctx.guild, 'Roster penalty given', [
    {name: 'Player', value: player, inline: true},
    {name: 'Discord user', value: userId ? `<@${userId}> (${record.userTag ?? userId})` : 'not matched', inline: true},
    {name: 'Time', value: penaltyLeft(record), inline: true},
    {name: 'Reason', value: record.reason ?? 'No reason provided'},
    {name: 'By', value: `<@${ctx.user.id}> (${ctx.user.tag ?? ctx.user.id})`},
    {name: 'Roster channel', value: channel ? `<#${channel.id}>` : 'not set', inline: true}
  ]);
}, {aliases: ['rosterblock', 'rosterpenalty', 'penalize']});

c('roster', 'unblock', 'Remove a roster penalty', [str('player', 'Penalized player name, Discord ID or mention', true, {max: 60})], async ctx => {
  requireManage(ctx);
  const raw = String(ctx.args.player ?? '').trim();
  const id = raw.replace(/[<@!>]/g, '');
  const entries = ctx.store.list(`rosterblock:${ctx.guild.id}:`);
  const hits = entries.filter(e => /^\d{17,20}$/.test(id) ? e.value?.userId === id : norm(e.value?.player) === norm(raw));
  if (!hits.length) throw new Error('No roster penalty found for that player.');
  for (const hit of hits) {
    ctx.store.delete(hit.key);
    const keyId = String(hit.key).split(':').slice(2).join(':');
    ctx.store.delete(appealKeyFor(ctx.guild.id, 'r', keyId));
  }
  const names = hits.map(h => h.value?.player).join(', ');
  await ctx.reply(`Penalty removed from: ${names}.`);
  await logEvent(ctx.store, ctx.guild, 'Roster penalty removed', [{name: 'Player', value: names, inline: true}, {name: 'By', value: `<@${ctx.user.id}>`}]);
}, {aliases: ['rosterunblock', 'rosterpardon']});

c('roster', 'vcmute', 'Mute a member in voice channels with the same appeal flow', [
  user('user'),
  str('duration', 'Penalty time', true, {choices: DURATION_CHOICES}),
  str('reason', 'Reason for the penalty', false, {max: 300})
], async ctx => {
  requireManage(ctx);
  const member = await ctx.guild.members.fetch(ctx.args.user).catch(() => null);
  if (!member) throw new Error('Member not found.');
  if (member.id === ctx.bot.id) throw new Error('I cannot mute myself.');
  const cfg = ctx.store.config(ctx.guild.id);
  if (isProtected(member, cfg)) throw new Error('That member has a role that cannot get a penalty.');
  try { await member.voice.setMute(true, ctx.args.reason ?? 'VC mute penalty'); }
  catch (e) { throw new Error('I cannot VC mute that member. Check my Mute Members permission and role position.'); }
  const record = {kind: 'vcmute', guildId: ctx.guild.id, userId: member.id, player: member.user?.tag ?? member.user?.username ?? member.id, reason: ctx.args.reason ?? null, by: ctx.user.id, byTag: ctx.user.tag ?? ctx.user.username ?? ctx.user.id, at: Date.now(), until: untilFor(ctx.args.duration)};
  ctx.store.set(penaltyKey(ctx.guild.id, 'v', member.id), record);
  ctx.store.delete(appealKeyFor(ctx.guild.id, 'v', member.id));
  await ctx.reply({content: `<@${member.id}> is now VC muted (${penaltyLeft(record)}).${record.reason ? ` Reason: ${record.reason}` : ''}`, components: [penaltyButtons('v', member.id)], allowedMentions: {parse: []}});
  await logEvent(ctx.store, ctx.guild, 'VC mute penalty', [
    {name: 'Member', value: `<@${member.id}>`, inline: true},
    {name: 'Time', value: penaltyLeft(record), inline: true},
    {name: 'Reason', value: record.reason ?? 'No reason given'},
    {name: 'By', value: `<@${ctx.user.id}> (${ctx.user.tag ?? ctx.user.id})`}
  ]);
}, {aliases: ['vcmute'], botPermissions: ['MuteMembers']});

c('roster', 'vcunmute', 'Remove a VC mute penalty', [user('user')], async ctx => {
  requireManage(ctx);
  const id = String(ctx.args.user ?? '').replace(/[<@!>]/g, '');
  const key = penaltyKey(ctx.guild.id, 'v', id);
  const record = ctx.store.get(key, null);
  const member = await ctx.guild.members.fetch(id).catch(() => null);
  if (!record && !member?.voice?.muted) throw new Error('No VC mute penalty found for that member.');
  if (member?.voice?.muted) await member.voice.setMute(false, 'VC mute penalty removed').catch(() => { throw new Error('I cannot unmute that member. Check my Mute Members permission.'); });
  ctx.store.delete(key);
  ctx.store.delete(appealKeyFor(ctx.guild.id, 'v', id));
  await ctx.reply(`VC mute penalty removed from <@${id}>.`);
  await logEvent(ctx.store, ctx.guild, 'VC mute penalty removed', [{name: 'Member', value: `<@${id}>`, inline: true}, {name: 'By', value: `<@${ctx.user.id}>`}]);
}, {aliases: ['vcunmute'], botPermissions: ['MuteMembers']});

c('roster', 'list', 'List roster penalties', [integer('page', 'Page', 1, 10000, false)], async ctx => {
  requireManage(ctx);
  const entries = ctx.store.list(`rosterblock:${ctx.guild.id}:`).filter(e => penaltyActive(e.value)).map(e => ({...e.value, kind: 'Roster'}))
    .concat(ctx.store.list(`vcmute:${ctx.guild.id}:`).filter(e => penaltyActive(e.value)).map(e => ({...e.value, kind: 'VC Mute'})))
    .sort((a, b) => String(a.player ?? '').localeCompare(String(b.player ?? '')));
  const page = ctx.args.page ?? 1;
  const slice = entries.slice((page - 1) * 15, page * 15);
  const text = slice.map(e => `**[${e.kind}] ${e.player}**${e.userId ? ` · <@${e.userId}>` : ''}${e.reason ? ` · ${e.reason}` : ''} · ${penaltyLeft(e)} · <t:${Math.floor((e.at ?? 0) / 1000)}:d>`).join('\n');
  await ctx.reply({embeds: [embed(`Roster penalties · page ${page}`, text.slice(0, 4000) || 'No active penalties.')]});
}, {aliases: ['rosterlist']});

c('roster', 'clear', 'Remove every roster penalty in this server', [str('confirm', 'Type yes to remove every roster penalty', true, {choices: ['yes', 'no']})], async ctx => {
  requireManage(ctx);
  if (ctx.args.confirm !== 'yes') throw new Error('Run again with confirm: yes to remove every roster penalty.');
  const blocks = ctx.store.list(`rosterblock:${ctx.guild.id}:`);
  for (const e of blocks) ctx.store.delete(e.key);
  const mutes = ctx.store.list(`vcmute:ctx.guild.id:`.replace('ctx.guild.id', ctx.guild.id));
  for (const e of mutes) {
    const member = await ctx.guild.members.fetch(e.value.userId).catch(() => null);
    if (member?.voice?.muted) await member.voice.setMute(false, 'Roster penalties cleared').catch(() => {});
    ctx.store.delete(e.key);
  }
  await ctx.reply(`Removed ${blocks.length + mutes.length} roster penalties.`);
  await logEvent(ctx.store, ctx.guild, 'Roster penalties cleared', [{name: 'Count', value: String(blocks.length + mutes.length), inline: true}, {name: 'By', value: `<@${ctx.user.id}>`}]);
}, {aliases: ['rosterclear'], botPermissions: ['MuteMembers']});

c('roster', 'check', 'Look up a player in the roster channel and penalty list', [str('player', 'Player name to find in the roster channel', true, {max: 60})], async ctx => {
  const data = await lookupPlayer(ctx.guild, ctx.store, ctx.args.player);
  if (!data.channel) throw new Error('No roster channel is set. Use /setup roster channel.');
  const lines = [];
  if (data.match) {
    const authorId = data.match.author?.id;
    lines.push(`Found in <#${data.channel.id}> by <@${authorId}> (${data.match.author?.tag ?? authorId}):`, String(data.match.content ?? '').slice(0, 600) || '(no text)', `Posted <t:${Math.floor((data.match.createdTimestamp ?? 0) / 1000)}:R>`);
  } else lines.push(`No roster message matches ${ctx.args.player}.`);
  const entries = ctx.store.list(`rosterblock:${ctx.guild.id}:`).filter(e => penaltyActive(e.value));
  const block = entries.find(e => norm(e.value?.player) === norm(ctx.args.player) || (data.match?.author?.id && e.value?.userId === data.match.author.id));
  lines.push(`Penalty status: ${block ? `active (${penaltyLeft(block.value)}${block.value?.reason ? ` — ${block.value.reason}` : ''})` : 'no penalty'}.`);
  if (data.match?.author?.id) {
    const vc = ctx.store.get(penaltyKey(ctx.guild.id, 'v', data.match.author.id), null);
    if (penaltyActive(vc)) lines.push(`VC mute penalty: active (${penaltyLeft(vc)}${vc.reason ? ` — ${vc.reason}` : ''}).`);
  }
  await ctx.reply({embeds: [embed('Roster check', lines.join('\n').slice(0, 4000))]});
}, {aliases: ['rostercheck']});

c('roster', 'players', 'List players found in the roster channel', [integer('page', 'Page', 1, 1000, false)], async ctx => {
  const data = await rosterRows(ctx.guild, ctx.store);
  if (!data) throw new Error('No roster channel is set. Use /setup roster channel.');
  const list = data.rows.filter(m => !m.author?.bot).map(m => ({name: nameFromMessage(m.content) || m.author?.username || 'unknown', author: m.author}));
  const page = ctx.args.page ?? 1;
  const slice = list.slice((page - 1) * 15, page * 15);
  const text = slice.map((p, i) => `${(page - 1) * 15 + i + 1}. **${p.name}**${p.author?.id ? ` · <@${p.author.id}>` : ''}`).join('\n');
  await ctx.reply({embeds: [embed(`Roster players · <#${data.channel.id}>`, text.slice(0, 4000) || 'No roster messages yet.')]});
}, {aliases: ['rosterplayers']});

c('roster', 'rate', 'Rate a roster player from 1 to 5 stars', [
  str('player', 'Player name', true, {max: 60}),
  integer('stars', 'Stars from 1 to 5', 1, 5),
  str('comment', 'Optional comment', false, {max: 200})
], async ctx => {
  const k = ratingKey(ctx.guild.id, ctx.args.player);
  const data = ctx.store.get(k, {player: String(ctx.args.player ?? '').trim(), ratings: {}});
  data.ratings[ctx.user.id] = {stars: ctx.args.stars, comment: ctx.args.comment ?? null, at: Date.now()};
  ctx.store.set(k, data);
  const all = Object.values(data.ratings);
  const avg = all.reduce((s, r) => s + r.stars, 0) / all.length;
  await ctx.reply(`You rated **${data.player}** ${ctx.args.stars}/5. Average: ${avg.toFixed(2)}/5 from ${all.length} rating${all.length === 1 ? '' : 's'}.`);
}, {aliases: ['rosterrate'], cooldown: 5000});

c('roster', 'rating', 'Show the rating of a roster player', [str('player', 'Player name', true, {max: 60})], async ctx => {
  const data = ctx.store.get(ratingKey(ctx.guild.id, ctx.args.player), null);
  if (!data || !Object.keys(data.ratings ?? {}).length) throw new Error('No ratings for that player yet.');
  const vals = Object.values(data.ratings), avg = vals.reduce((s, r) => s + r.stars, 0) / vals.length;
  const rows = Object.entries(data.ratings).slice(-10).map(([id, r]) => `<@${id}>: ${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}${r.comment ? ` — ${r.comment}` : ''}`);
  await ctx.reply({embeds: [embed(`Rating · ${data.player}`, `Average: **${avg.toFixed(2)}/5** from ${vals.length} rating${vals.length === 1 ? '' : 's'}\n${rows.join('\n')}`.slice(0, 3800))]});
}, {aliases: ['rosterrating']});

c('roster', 'top', 'Show the highest rated roster players', [integer('page', 'Page', 1, 1000, false)], async ctx => {
  const rows = ctx.store.list(`rosterrating:${ctx.guild.id}:`).map(e => {
    const vals = Object.values(e.value?.ratings ?? {});
    return {player: e.value?.player ?? e.key.split(':').at(-1), count: vals.length, avg: vals.length ? vals.reduce((s, r) => s + r.stars, 0) / vals.length : 0};
  }).filter(r => r.count > 0).sort((a, b) => b.avg - a.avg || b.count - a.count || String(a.player).localeCompare(String(b.player)));
  const page = ctx.args.page ?? 1;
  const slice = rows.slice((page - 1) * 15, page * 15);
  const text = slice.map((r, i) => `${(page - 1) * 15 + i + 1}. **${r.player}** — ${r.avg.toFixed(2)}/5 (${r.count} rating${r.count === 1 ? '' : 's'})`).join('\n');
  await ctx.reply({embeds: [embed('Roster ratings', text.slice(0, 4000) || 'No ratings yet. Use /roster rate player:<name> stars:<1-5>.')]});
}, {aliases: ['rostertop']});
