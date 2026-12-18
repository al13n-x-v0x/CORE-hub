import {randomInt} from 'node:crypto';
import {ActionRowBuilder,ButtonBuilder,ButtonStyle,PermissionFlagsBits as P} from 'discord.js';
import {command as c,str,user,channel} from './registry.js';
import {embed,safeSend} from './ui.js';

const pick = a => a[randomInt(a.length)];

const actions = {
  slap: ['playfully slaps', '✋'],
  hug: ['hugs', '🫂'],
  pat: ['pats', '🤚'],
  bonk: ['bonks', '🔨'],
  highfive: ['high-fives', '🙌'],
  wave: ['waves at', '👋'],
  poke: ['pokes', '👉'],
  cuddle: ['cuddles', '💛'],
  cheer: ['cheers for', '🎉'],
  boop: ['boops', '☝️'],
  dance: ['dances with', '🕺'],
  fistbump: ['fist-bumps', '🤜'],
  kiss: ['kisses', '😘'],
  blowkiss: ['blows a kiss at', '💋'],
  bite: ['playfully bites', '😋'],
  lick: ['licks', '👅'],
  feed: ['feeds snacks to', '🍪'],
  handhold: ['holds hands with', '🤝'],
  snuggle: ['snuggles with', '🧸'],
  tickle: ['tickles', '🤣'],
  wink: ['winks at', '😉'],
  salute: ['salutes', '🫡'],
  bow: ['bows to', '🙇'],
  thumbsup: ['gives a thumbs up to', '👍'],
  facepalm: ['facepalms at', '🤦'],
  laugh: ['laughs with', '😂'],
  stare: ['stares at', '👀'],
  yeet: ['yeets', '🚀'],
  presents: ['gives a present to', '🎁'],
  waveback: ['waves back at', '👋'],
  comfort: ['comforts', '🫂'],
  protect: ['protects', '🛡️']
};
for (const [name, [verb, emoji]] of Object.entries(actions)) {
  c('action', name, `${name} another member with a reaction GIF`, [user()], async ctx => {
    if (ctx.args.user === ctx.user.id) throw new Error('Pick another member.');
    await ctx.guild.members.fetch(ctx.args.user);
    if (ctx.store.get(`actions:${ctx.guild.id}:${ctx.args.user}`, true) === false) throw new Error('That member has opted out of action commands.');
    const description = `<@${ctx.user.id}> ${verb} <@${ctx.args.user}>!`, panel = embed(`${emoji} ${name}`, description);
    try {
      const {reactionGif} = await import('./media.js');
      const gif = await reactionGif(name);
      if (gif) panel.setImage(gif.url).setDescription(`${description}\n[Reaction GIF${gif.source ? ` · ${gif.source}` : ''}](https://nekos.best/)`);
    } catch (error) { console.error('Action GIF lookup:', name, error.code ?? error.name); }
    await ctx.reply({embeds: [panel]});
  }, {root: true, aliases: [name], cooldown: 2500});
}

const ROASTS = [
  'Your aim is so bad, even the training dummy feels safe.',
  'You sweat more in one ranked match than the whole lobby combined.',
  'Your strategy is "run forward and hope".',
  'You are the reason the tutorial has a tutorial.',
  'Your ping is fine. Your decisions are not.',
  'You loot like a goblin and share like a rock.',
  'You call it a tactical retreat. We call it running away.',
  'Your K/D ratio is a secret you keep from yourself.',
  'You respawn faster than you learn.',
  'You have main character energy and side quest results.',
  'Your keyboard must be tired from pressing W that hard.',
  'You treat every boss fight like a cardio session.',
  'You are the player who reads the patch notes last.',
  'Your lucky item is the respawn button.',
  'You bring snacks to the lobby and zero to the objective.',
  'You say "one more game" like it is a personality.',
  'Your gaming chair deserves a better player.',
  'You miss 100 percent of the shots you do not take. You also miss the ones you take.',
  'You are proof that practice makes progress, eventually.',
  'Your team carries you like a shiny collectible.',
  'You aim with your elbows and think with your ping.',
  'Your loadout is expensive. Your results are free.',
  'You are the reason the lobby has a surrender button.',
  'Your reload speed is faster than your thinking speed.',
  'You call out the enemy after they already hit you.',
  'Your minimap is decorative, right?',
  'You guard the respawn point like it pays rent.'
];
const SWEATY_ROASTS = [
  'Calm down, tryhard. It is a lobby, not the world final.',
  'You are sweating so hard the AC is asking for backup.',
  'Put the sweat towel down. The scoreboard already forgave you.',
  'You rage in caps lock like the keyboard owes you money.',
  'You W-key like the floor is lava and the enemy is a mosquito.',
  'Your sweat has sweat. Hydrate and try again.',
  'You take every game personally. The game does not know you.',
  'You are what happens when a sweat emoji learns to type.',
  'You watch every guide and still ask where the jump button is.',
  'Your sweat is so strong it could carry the whole lobby, and yet here we are.',
  'You sweat in practice mode. Practice mode is not even ranked.',
  'You sweat over a casual match like there is a trophy made of pure salt.',
  'Your chair has a sweat stain shaped like your rank.',
  'You type gg before the match starts because you already know how it ends.'
];

c('fun', 'roast', 'Playfully roast a member', [user(), str('spice', 'Roast style', false, {choices: ['mild', 'spicy']})], async ctx => {
  if (ctx.args.user === ctx.user.id) throw new Error('Pick another member to roast.');
  const spicy = (ctx.args.spice ?? 'mild').toLowerCase() === 'spicy';
  const line = pick(spicy ? SWEATY_ROASTS : ROASTS);
  await ctx.reply({embeds: [embed('🔥 Roast', `<@${ctx.args.user}>, ${line}\n\nFrom <@${ctx.user.id}> · ${spicy ? 'Spicy' : 'Mild'} mode · just for fun`)]});
}, {root: true, aliases: ['roast'], cooldown: 3000});

c('fun', 'roastkit', 'Send a full roast kit: three roasts in one card', [user()], async ctx => {
  if (ctx.args.user === ctx.user.id) throw new Error('Pick another member for the roast kit.');
  const all = [...ROASTS, ...SWEATY_ROASTS];
  const lines = [];
  for (let i = 0; i < 3; i++) {
    const left = all.filter(l => !lines.includes(l));
    lines.push(pick(left));
  }
  const text = lines.map((l, i) => `**${i + 1}.** ${l}`).join('\n');
  await ctx.reply({embeds: [embed('🔥 Roast kit', `<@${ctx.args.user}> got the full kit from <@${ctx.user.id}>:\n\n${text}\n\nJust for fun. Hydrate and queue again.`)]});
}, {root: true, aliases: ['roastkit', 'kit'], cooldown: 4000});

const GIFTS = [
  {emoji: '🧸', name: 'Teddy Bear', tier: 'Common', color: 0x95a5a6},
  {emoji: '🍪', name: 'Cookie Box', tier: 'Common', color: 0x95a5a6},
  {emoji: '☕', name: 'Hot Cocoa', tier: 'Common', color: 0x95a5a6},
  {emoji: '🎮', name: 'Game Controller', tier: 'Common', color: 0x95a5a6},
  {emoji: '🧦', name: 'Cozy Socks', tier: 'Common', color: 0x95a5a6},
  {emoji: '🍕', name: 'Pizza Slice', tier: 'Common', color: 0x95a5a6},
  {emoji: '💎', name: 'Shiny Gem', tier: 'Rare', color: 0x3498db},
  {emoji: '🎧', name: 'Gaming Headset', tier: 'Rare', color: 0x3498db},
  {emoji: '🎫', name: 'Mystery Ticket', tier: 'Rare', color: 0x3498db},
  {emoji: '🐉', name: 'Tiny Dragon', tier: 'Rare', color: 0x3498db},
  {emoji: '🌟', name: 'Lucky Star', tier: 'Rare', color: 0x3498db},
  {emoji: '👑', name: 'Royal Crown', tier: 'Epic', color: 0x9b59b6},
  {emoji: '🪄', name: 'Magic Wand', tier: 'Epic', color: 0x9b59b6},
  {emoji: '🦄', name: 'Pixel Unicorn', tier: 'Epic', color: 0x9b59b6},
  {emoji: '🚀', name: 'Rocket Ship', tier: 'Epic', color: 0x9b59b6},
  {emoji: '🔥', name: 'Phoenix Feather', tier: 'Legendary', color: 0xf1c40f},
  {emoji: '🏆', name: 'Golden Trophy', tier: 'Legendary', color: 0xf1c40f},
  {emoji: '🐲', name: 'Star Dragon', tier: 'Legendary', color: 0xf1c40f},
  {emoji: '🌙', name: 'Moon Plushie', tier: 'Rare', color: 0x3498db},
  {emoji: '🍩', name: 'Donut Tower', tier: 'Common', color: 0x95a5a6},
  {emoji: '🕹️', name: 'Retro Arcade Stick', tier: 'Rare', color: 0x3498db},
  {emoji: '💌', name: 'Love Letter', tier: 'Epic', color: 0x9b59b6},
  {emoji: '🧋', name: 'Boba Tea', tier: 'Common', color: 0x95a5a6},
  {emoji: '🦊', name: 'Fox Companion', tier: 'Epic', color: 0x9b59b6},
  {emoji: '🌌', name: 'Galaxy Jar', tier: 'Legendary', color: 0xf1c40f}
];
const TIER_CHANCE = [['Common', 58], ['Rare', 27], ['Epic', 11], ['Legendary', 4]];
function rollGift() {
  const roll = randomInt(100);
  let total = 0, tier = 'Common';
  for (const [name, chance] of TIER_CHANCE) { total += chance; if (roll < total) { tier = name; break; } }
  const pool = GIFTS.filter(g => g.tier === tier);
  return pick(pool.length ? pool : GIFTS);
}
function bumpGift(store, guildId, userId, field) {
  const key = `giftstats:${guildId}:${userId}`;
  const row = store.get(key, {sent: 0, received: 0, last: 0});
  row[field] = (row[field] ?? 0) + 1;
  row.last = Date.now();
  store.set(key, row);
  return row;
}

c('fun', 'gift', 'Send a surprise gift to a member', [user(), str('note', 'Optional note for the gift', false, {max: 200})], async ctx => {
  if (ctx.args.user === ctx.user.id) throw new Error('Pick another member to gift.');
  const member = await ctx.guild.members.fetch(ctx.args.user).catch(() => null);
  if (!member) throw new Error('Member not found in this server.');
  const gift = rollGift();
  bumpGift(ctx.store, ctx.guild.id, ctx.user.id, 'sent');
  bumpGift(ctx.store, ctx.guild.id, member.id, 'received');
  const description = `<@${ctx.user.id}> sent **${gift.emoji} ${gift.name}** to <@${member.id}>!\nTier: **${gift.tier}**${ctx.args.note ? `\nNote: ${ctx.args.note}` : ''}`;
  await ctx.reply({embeds: [embed('🎁 Gift delivered', description).setColor(gift.color)]});
}, {root: true, aliases: ['gift'], cooldown: 3000});

c('fun', 'roastgift', 'Send a gift with a playful roast', [user(), str('note', 'Optional extra note', false, {max: 160})], async ctx => {
  if (ctx.args.user === ctx.user.id) throw new Error('Pick another member for the roast gift.');
  const member = await ctx.guild.members.fetch(ctx.args.user).catch(() => null);
  if (!member) throw new Error('Member not found in this server.');
  const gift = rollGift();
  const line = pick([...ROASTS, ...SWEATY_ROASTS]);
  bumpGift(ctx.store, ctx.guild.id, ctx.user.id, 'sent');
  bumpGift(ctx.store, ctx.guild.id, member.id, 'received');
  const description = `<@${ctx.user.id}> sent **${gift.emoji} ${gift.name}** (${gift.tier}) to <@${member.id}> with a roast:\n"${line}"${ctx.args.note ? `\nExtra note: ${ctx.args.note}` : ''}`;
  await ctx.reply({embeds: [embed('🎁🔥 Roast gift', description).setColor(gift.color)]});
}, {root: true, aliases: ['roastgift', 'giftroast'], cooldown: 3000});

c('fun', 'gifts', 'Show gift counts for a member', [user('user', false)], async ctx => {
  const id = ctx.args.user ?? ctx.user.id;
  const row = ctx.store.get(`giftstats:${ctx.guild.id}:${id}`, {sent: 0, received: 0, last: 0});
  const member = await ctx.guild.members.fetch(id).catch(() => null);
  await ctx.reply({embeds: [embed('🎁 Gift stats', `${member ? `<@${id}>` : `<@${id}>`}\nGifts sent: **${row.sent ?? 0}**\nGifts received: **${row.received ?? 0}**${row.last ? `\nLast gift: <t:${Math.floor(row.last / 1000)}:R>` : ''}`)]});
}, {root: true, aliases: ['gifts'], cooldown: 2000});

c('fun', 'embed', 'Post a custom embed in a channel', [
  str('description', 'Text inside the embed', true, {max: 2000}),
  str('title', 'Embed title', false, {max: 200}),
  channel('channel', false),
  str('color', 'Hex color, for example 20d9c2', false, {max: 7})
], async ctx => {
  const allowed = ctx.member.permissions?.has?.(P.ManageMessages) || ctx.member.permissions?.has?.(P.ManageGuild) || ctx.member.permissions?.has?.(P.Administrator);
  if (!allowed) throw new Error('You need Manage Messages or Manage Server permission to post embeds.');
  const target = ctx.args.channel ? await ctx.guild.channels.fetch(ctx.args.channel).catch(() => null) : ctx.channel;
  if (!target?.isTextBased?.()) throw new Error('Choose an accessible text channel.');
  if (!target.permissionsFor?.(ctx.bot)?.has?.(['SendMessages', 'EmbedLinks'])) throw new Error('I need Send Messages and Embed Links in that channel.');
  const card = embed(ctx.args.title ?? 'Embed', ctx.args.description);
  if (ctx.args.color) {
    const hex = ctx.args.color.replace(/^#/, '');
    if (!/^[0-9a-f]{6}$/i.test(hex)) throw new Error('Use six hexadecimal digits for the color.');
    card.setColor(parseInt(hex, 16));
  }
  await safeSend(target, {embeds: [card]});
  await ctx.reply(`Embed posted in <#${target.id}>.`);
}, {root: true, aliases: ['embed'], cooldown: 2000});

const QUESTIONS = [
  ['Which language runs natively in a web browser?', ['JavaScript', 'Rust', 'C', 'Go'], 0],
  ['Which Minecraft dimension has End Cities?', ['Overworld', 'Nether', 'The End', 'Deep Dark'], 2],
  ['What does CPU stand for?', ['Central Processing Unit', 'Computer Power Utility', 'Core Program Unit', 'Central Pixel Unit'], 0],
  ['Which number is binary 1010?', ['8', '9', '10', '12'], 2],
  ['Which game features the agent Jett?', ['Valorant', 'Apex Legends', 'Overwatch', 'Fortnite'], 0],
  ['What is the capital of Japan?', ['Tokyo', 'Osaka', 'Kyoto', 'Seoul'], 0],
  ['How many bits are in one byte?', ['4', '8', '16', '32'], 1],
  ['Which planet is closest to the Sun?', ['Mercury', 'Venus', 'Earth', 'Mars'], 0],
  ['What does HTTP stand for?', ['HyperText Transfer Protocol', 'High Transfer Text Program', 'Hyperlink Text Type Protocol', 'Host Transfer Text Page'], 0],
  ['Which Roblox studio tool moves parts?', ['Select', 'Move', 'Scale', 'Rotate'], 1],
  ['What color do you get mixing blue and yellow?', ['Green', 'Purple', 'Orange', 'Brown'], 0],
  ['Which is the largest ocean?', ['Pacific', 'Atlantic', 'Indian', 'Arctic'], 0],
  ['What does RAM stand for?', ['Random Access Memory', 'Rapid Access Mode', 'Read Access Memory', 'Runtime Active Memory'], 0],
  ['How many sides does a hexagon have?', ['5', '6', '7', '8'], 1],
  ['Which year did the first iPhone launch?', ['2005', '2007', '2009', '2011'], 1],
  ['What is 12 x 12?', ['124', '132', '144', '154'], 2],
  ['Which gas do plants absorb?', ['Oxygen', 'Carbon Dioxide', 'Nitrogen', 'Helium'], 1],
  ['Which of these is a prime number?', ['9', '15', '17', '21'], 2],
  ['What does GPU stand for?', ['Graphics Processing Unit', 'General Program Unit', 'Game Power Utility', 'Graphics Power Utility'], 0],
  ['Which sport uses a shuttlecock?', ['Tennis', 'Badminton', 'Squash', 'Cricket'], 1],
  ['How many players are on a soccer team on the field?', ['9', '10', '11', '12'], 2],
  ['Which metal is liquid at room temperature?', ['Iron', 'Mercury', 'Copper', 'Zinc'], 1],
  ['What is the square root of 81?', ['7', '8', '9', '10'], 2],
  ['Which game company made Minecraft?', ['Mojang', 'Epic Games', 'Valve', 'Ubisoft'], 0],
  ['What is the boiling point of water in Celsius?', ['90', '95', '100', '110'], 2],
  ['Which part of a computer stores files long-term?', ['RAM', 'SSD', 'CPU', 'GPU'], 1],
  ['What does URL stand for?', ['Uniform Resource Locator', 'Universal Reference Link', 'Unified Resource Language', 'User Requested Location'], 0],
  ['Which shape has no corners?', ['Triangle', 'Square', 'Circle', 'Pentagon'], 2]
];
const shuffle = arr => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const infiniteId = () => Date.now().toString(36) + randomInt(1000000).toString(36);
function quizButtons(id, q) {
  const row = new ActionRowBuilder().addComponents(q[1].map((label, i) => new ButtonBuilder().setCustomId(`inf:${id}:${i}`).setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Secondary)));
  const stop = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`infstop:${id}`).setLabel('Stop').setStyle(ButtonStyle.Danger));
  return [row, stop];
}
function quizPayload(state) {
  const q = QUESTIONS[state.order[state.pos]];
  return {embeds: [embed('♾️ Endless quiz', `**${q[0]}**\nScore: **${state.score}** · Question ${state.answered + 1}`)], components: quizButtons(state.id, q)};
}

c('fun', 'infinite', 'Play an endless quiz and earn rewards', [], async ctx => {
  const id = infiniteId();
  const state = {id, guild: ctx.guild.id, user: ctx.user.id, order: shuffle(QUESTIONS.map((_, i) => i)), pos: 0, score: 0, answered: 0, expires: Date.now() + 900000};
  ctx.store.set(`infiniteq:${id}`, state);
  await ctx.reply(quizPayload(state));
}, {root: true, aliases: ['infinite'], cooldown: 5000});

export async function gameplusComponent(ctx, interaction) {
  if (!interaction.isButton()) return false;
  const [kind, id, choice] = interaction.customId.split(':');
  if (kind !== 'inf' && kind !== 'infstop') return false;
  const key = `infiniteq:${id}`, state = ctx.store.get(key);
  if (!state || state.guild !== ctx.guild.id) throw new Error('This endless quiz ended. Start a new one with /infinite.');
  if (state.user !== ctx.user.id) throw new Error('Only the player who started this quiz can answer.');
  if (state.expires < Date.now()) {
    ctx.store.delete(key);
    await interaction.message.edit({components: []}).catch(() => {});
    throw new Error('This quiz expired. Start a new one with /infinite.');
  }
  if (kind === 'infstop') {
    ctx.store.delete(key);
    await interaction.message.edit({content: `Endless quiz stopped. Final score: **${state.score}** from ${state.answered} questions.`, embeds: [], components: []}).catch(() => {});
    await ctx.reply(`Final score: **${state.score}**.`);
    return true;
  }
  const q = QUESTIONS[state.order[state.pos]];
  const correct = q[2] === Number(choice);
  if (correct) {
    ctx.store.member(ctx.guild.id, ctx.user.id);
    ctx.store.db.prepare('UPDATE members SET coins=coins+5 WHERE guild=? AND user=?').run(ctx.guild.id, ctx.user.id);
  }
  const reward = correct ? ' +5 coins.' : ` The answer was **${q[1][q[2]]}**`;
  state.score += correct ? 1 : 0;
  state.answered += 1;
  state.pos += 1;
  if (state.pos >= state.order.length) { state.order = shuffle(QUESTIONS.map((_, i) => i)); state.pos = 0; }
  state.expires = Date.now() + 900000;
  ctx.store.set(key, state);
  await interaction.message.edit(quizPayload(state)).catch(() => {});
  await ctx.reply(`${correct ? 'Correct!' : 'Wrong.'}${reward} Next question is ready.`);
  return true;
}
