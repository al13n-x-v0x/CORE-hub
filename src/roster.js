import {PermissionFlagsBits as P} from 'discord.js';
import {command as c,str,user,integer,channel} from './registry.js';
import {embed,textChannel} from './ui.js';
import {logEvent} from './eventlog.js';

export const norm = s => String(s ?? '').toLowerCase().replace(/^[@#]+/, '').replace(/\s+/g, ' ').trim();
export const slug = s => norm(s).replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'player';
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const blockKey = (guildId, player) => `rosterblock:${guildId}:${slug(player)}`;
const ratingKey = (guildId, player) => `rosterrating:${guildId}:${slug(player)}`;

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

export function findBlock(store, member, guildId) {
  if (!member || member.user?.bot) return null;
  const cfg = store.config(guildId);
  const entries = store.list(`rosterblock:${guildId}:`);
  if (!entries.length) return null;
  if (isProtected(member, cfg)) return null;
  const byId = entries.find(e => e.value?.userId && e.value.userId === member.id);
  if (byId) return byId.value;
  const names = new Set([member.user?.username, member.user?.globalName, member.displayName, member.nickname].filter(Boolean).map(norm));
  const byName = entries.find(e => names.has(norm(e.value?.player)));
  return byName ? byName.value : null;
}

export function rosterDenied(store, member, guild, cmd) {
  if (!member || member.user?.bot || !guild) return null;
  const cfg = store.config(guild.id);
  if (cmd && cmd.group === 'roster' && canManage(member, cfg)) return null;
  return findBlock(store, member, guild.id);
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

c('setup', 'roster', 'Set the roster channel and the roles that can block or cannot be blocked', [
  channel('channel', false),
  str('name', 'Roster channel name, if you do not pick a channel', false, {max: 100}),
  str('action', 'Role change: add, remove or reset', false, {choices: ['add', 'remove', 'reset']}),
  roleOpt('exemptrole', 'Role that cannot be blocked', false),
  roleOpt('staffrole', 'Role that can block and unblock', false)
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
    for (const [arg, field, label] of [['exemptrole', 'rosterProtectedRoles', 'cannot be blocked'], ['staffrole', 'rosterStaffRoles', 'can block and unblock']]) {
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
    return ctx.reply({embeds: [embed('Roster settings', ['Roster channel: ' + chText, 'Cannot be blocked: ' + exemptText, 'Can block and unblock: ' + staffText, '', 'Set the channel with /setup roster channel:#channel. Then use /roster block player:<name>.'].join('\n'))]});
  }
  ctx.store.configure(ctx.guild.id, patch);
  await ctx.reply(notes.join('\n'));
  await logEvent(ctx.store, ctx.guild, 'Roster settings changed', [
    {name: 'Changed by', value: `<@${ctx.user.id}> (${ctx.user.tag ?? ctx.user.username ?? ctx.user.id})`},
    {name: 'Changes', value: notes.join(' ')}
  ]);
}, {permission: 'ManageGuild', private: true});

c('roster', 'block', 'Block a roster player from using bot commands', [
  str('player', 'Player name from the roster channel', true, {max: 60}),
  str('reason', 'Reason for the block', false, {max: 300}),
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
  if (userId && userId === ctx.bot.id) throw new Error('I cannot block myself.');
  const member = userId ? await ctx.guild.members.fetch(userId).catch(() => null) : null;
  if (member && isProtected(member, cfg)) throw new Error('That member has a role that cannot be blocked.');
  const record = {player, userId: userId ?? null, userTag: member?.user?.tag ?? found?.author?.tag ?? null, reason: ctx.args.reason ?? null, by: ctx.user.id, at: Date.now(), messageId: found?.id ?? null};
  ctx.store.set(blockKey(ctx.guild.id, player), record);
  const where = found ? `Matched to roster message by <@${userId}>.` : (userId ? `Blocked Discord user <@${userId}>.` : 'No roster message matched; the name is blocked.');
  await ctx.reply(`${player} is now blocked from using commands. ${where}${record.reason ? ` Reason: ${record.reason}` : ''}`);
  await logEvent(ctx.store, ctx.guild, 'Roster player blocked', [
    {name: 'Player', value: player, inline: true},
    {name: 'Discord user', value: userId ? `<@${userId}> (${record.userTag ?? userId})` : 'not matched', inline: true},
    {name: 'Reason', value: record.reason ?? 'No reason provided'},
    {name: 'By', value: `<@${ctx.user.id}> (${ctx.user.tag ?? ctx.user.id})`},
    {name: 'Roster channel', value: channel ? `<#${channel.id}>` : 'not set', inline: true}
  ]);
}, {aliases: ['rosterblock']});

c('roster', 'unblock', 'Remove a roster block', [str('player', 'Blocked player name, Discord ID or mention', true, {max: 60})], async ctx => {
  requireManage(ctx);
  const raw = String(ctx.args.player ?? '').trim();
  const id = raw.replace(/[<@!>]/g, '');
  const entries = ctx.store.list(`rosterblock:${ctx.guild.id}:`);
  const hits = entries.filter(e => /^\d{17,20}$/.test(id) ? e.value?.userId === id : norm(e.value?.player) === norm(raw));
  if (!hits.length) throw new Error('No block found for that player.');
  for (const hit of hits) ctx.store.delete(hit.key);
  const names = hits.map(h => h.value?.player).join(', ');
  await ctx.reply(`Unblocked: ${names}.`);
  await logEvent(ctx.store, ctx.guild, 'Roster player unblocked', [{name: 'Player', value: names, inline: true}, {name: 'By', value: `<@${ctx.user.id}>`}]);
}, {aliases: ['rosterunblock']});

c('roster', 'list', 'List blocked roster players', [integer('page', 'Page', 1, 10000, false)], async ctx => {
  requireManage(ctx);
  const entries = ctx.store.list(`rosterblock:${ctx.guild.id}:`).sort((a, b) => String(a.value?.player ?? '').localeCompare(String(b.value?.player ?? '')));
  const page = ctx.args.page ?? 1;
  const slice = entries.slice((page - 1) * 15, page * 15);
  const text = slice.map(e => `**${e.value?.player}**${e.value?.userId ? ` · <@${e.value.userId}>` : ''}${e.value?.reason ? ` · ${e.value.reason}` : ''} · <t:${Math.floor((e.value?.at ?? 0) / 1000)}:d>`).join('\n');
  await ctx.reply({embeds: [embed(`Roster blocks · page ${page}`, text.slice(0, 4000) || 'No blocked players.')]});
}, {aliases: ['rosterlist']});

c('roster', 'clear', 'Remove every roster block in this server', [str('confirm', 'Type yes to remove every roster block', true, {choices: ['yes', 'no']})], async ctx => {
  requireManage(ctx);
  if (ctx.args.confirm !== 'yes') throw new Error('Run again with confirm: yes to remove every roster block.');
  const entries = ctx.store.list(`rosterblock:${ctx.guild.id}:`);
  for (const e of entries) ctx.store.delete(e.key);
  await ctx.reply(`Removed ${entries.length} roster blocks.`);
  await logEvent(ctx.store, ctx.guild, 'Roster blocks cleared', [{name: 'Count', value: String(entries.length), inline: true}, {name: 'By', value: `<@${ctx.user.id}>`}]);
}, {aliases: ['rosterclear']});

c('roster', 'check', 'Look up a player in the roster channel', [str('player', 'Player name to find in the roster channel', true, {max: 60})], async ctx => {
  const data = await lookupPlayer(ctx.guild, ctx.store, ctx.args.player);
  if (!data.channel) throw new Error('No roster channel is set. Use /setup roster channel.');
  const lines = [];
  if (data.match) {
    const authorId = data.match.author?.id;
    lines.push(`Found in <#${data.channel.id}> by <@${authorId}> (${data.match.author?.tag ?? authorId}):`, String(data.match.content ?? '').slice(0, 600) || '(no text)', `Posted <t:${Math.floor((data.match.createdTimestamp ?? 0) / 1000)}:R>`);
  } else lines.push(`No roster message matches ${ctx.args.player}.`);
  const entries = ctx.store.list(`rosterblock:${ctx.guild.id}:`);
  const block = entries.find(e => norm(e.value?.player) === norm(ctx.args.player) || (data.match?.author?.id && e.value?.userId === data.match.author.id));
  lines.push(`Block status: ${block ? `blocked${block.value?.reason ? ` (${block.value.reason})` : ''}` : 'not blocked'}.`);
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
