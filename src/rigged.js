import { randomInt } from 'node:crypto';
import { command as c, str, integer, user, role } from './registry.js';
import { embed, button, safeSend } from './ui.js';

// A rigged giveaway looks like a normal one. The chosen member or the members
// of the chosen role are placed at the front of the winner list when it ends.
export function riggedWinners(client, data, previous = []) {
  const count = Math.max(1, Number(data.winners) || 1);
  const winners = [];
  const add = (id) => {
    if (id && !winners.includes(id)) winners.push(id);
  };
  if (data.forcedUser) add(data.forcedUser);
  if (data.forcedRole) {
    return (async () => {
      const guild = await client.guilds.fetch(data.guild).catch(() => null);
      const members = guild ? await guild.members.fetch().catch(() => null) : null;
      const holders = members ? [...members.values()].filter(m => !m.user.bot && m.roles.cache.has(data.forcedRole)).map(m => m.id) : [];
      const entered = holders.filter(id => (data.entries ?? []).includes(id));
      const pool = entered.length ? entered : holders;
      while (pool.length && winners.length < count) add(pool.splice(randomInt(pool.length), 1)[0]);
      const rest = [...new Set(data.entries ?? [])].filter(id => !previous.includes(id) && !winners.includes(id));
      while (rest.length && winners.length < count) add(rest.splice(randomInt(rest.length), 1)[0]);
      return winners.slice(0, count);
    })();
  }
  const rest = [...new Set(data.entries ?? [])].filter(id => !previous.includes(id) && !winners.includes(id));
  while (rest.length && winners.length < count) add(rest.splice(randomInt(rest.length), 1)[0]);
  return winners.slice(0, count);
}

export async function createRiggedGiveaway(ctx) {
  const forcedUser = ctx.args.user ?? null;
  const forcedRole = ctx.args.role ?? null;
  if (!forcedUser && !forcedRole) throw new Error('Choose a winner member or a winner role.');
  const ends = Date.now() + ctx.args.minutes * 60000;
  const msg = await safeSend(ctx.channel, {
    embeds: [embed('🎉 Giveaway', `**${ctx.args.prize}**\nWinners: ${ctx.args.winners}\nEnds <t:${Math.floor(ends / 1000)}:R>\nPress Enter to join. Press again to leave.`)],
    components: [button('giveaway:enter', 'Enter / leave')]
  });
  ctx.store.set(`giveaway:${ctx.guild.id}:${msg.id}`, {
    guild: ctx.guild.id,
    channel: ctx.channel.id,
    message: msg.id,
    prize: ctx.args.prize,
    winners: ctx.args.winners,
    ends,
    entries: [],
    ended: false,
    forcedUser,
    forcedRole
  });
  return {forcedUser, forcedRole};
}

c('giveaway', 'rigged', 'Start a giveaway that only a chosen member or role can win', [
  str('prize', 'Prize description', true, {max: 200}),
  integer('minutes', 'Duration in minutes', 1, 10080),
  integer('winners', 'Number of winners', 1, 10),
  user('user', false),
  role('role', false)
], async ctx => {
  const info = await createRiggedGiveaway(ctx);
  const who = info.forcedUser ? `<@${info.forcedUser}>` : `<@&${info.forcedRole}>`;
  await ctx.reply(`Rigged giveaway started. Only ${info.forcedUser ? 'this member' : 'this role'} can win: ${who}.`);
}, {permission: 'ManageGuild', private: true});
