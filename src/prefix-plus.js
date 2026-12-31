import {randomInt} from 'node:crypto';
import {command as c,commands,str,integer,channel} from './registry.js';
import './roster.js';
import './gameplus.js';
// Remove the old slash groups and the coin reward commands. Root commands (slap, gift, roast, embed) stay.
const removedGroups=new Set(['invite','economy']);
for(let i=commands.length-1;i>=0;i--){
 const cmd=commands[i];
 if((removedGroups.has(cmd.group)&&!cmd.root)||(cmd.group==='action'&&!cmd.root)||(cmd.group==='embed'&&cmd.name==='invite'))commands.splice(i,1);
}
// Discord limits one slash command to 25 subcommands. Keep less-used setup helpers prefix-only.
for(const cmd of commands){
 if(cmd.group==='setup'&&(cmd.name==='ratings'||cmd.name==='wizard'))cmd.prefixOnly=true;
}
const pick=a=>a[randomInt(a.length)];
const add=(name,description,options,execute,extra={})=>c('extra',name,description,options,execute,{prefixOnly:true,aliases:[name],...extra});
const text=()=>str('text','Text',true,{max:500});
export function alwaysAllowed(cmd){return !!cmd&&(cmd.group==='mod'||cmd.group==='roster'||(cmd.group==='setup'&&(cmd.name==='commandchannels'||cmd.name==='roster')));}
export function commandsBlocked(ch,cfg){
 if(!ch)return false;
 const ids=[ch.id,ch.parentId].filter(Boolean),rule=cfg?.commandChannels??{};
 if(ids.some(id=>rule[id]==='block'))return true;
 if(ids.some(id=>rule[id]==='allow'))return false;
 return [ch.name,ch.parent?.name].some(name=>String(name??'').toLowerCase().split(/[^a-z0-9]+/).includes('general'));
}
c('setup','commandchannels','Allow or block commands in a channel',[channel(),str('mode','Channel rule',true,{choices:['allow','block','reset']})],async ctx=>{
 const cfg=ctx.store.config(ctx.guild.id),rules={...cfg.commandChannels};
 if(ctx.args.mode==='reset')delete rules[ctx.args.channel];else rules[ctx.args.channel]=ctx.args.mode;
 ctx.store.configure(ctx.guild.id,{commandChannels:rules});await ctx.reply('Command channel rule saved. General channels are blocked by default.');
},{permission:'ManageGuild',private:true});
export function replyKey(guild,name){return `custom-reply:${guild}:${name}`;}
export function validateReplyName(name,cfg={}){
 if(!/^[a-z][a-z0-9_-]{0,31}$/.test(name)||['constructor','prototype','__proto__'].includes(name))throw Error('Use a lowercase name of 1–32 letters, digits, underscores or hyphens.');
 if(commands.some(c=>c.group===name||(c.aliases??[]).includes(name))||Object.hasOwn(cfg.aliases??{},name))throw Error('That name is already used by a command or alias.');
}
c('reply','set','Create or replace a custom prefix reply',[str('name','Command name',true,{max:32}),str('text','Reply text',true,{max:1800})],async ctx=>{validateReplyName(ctx.args.name,ctx.store.config(ctx.guild.id));ctx.store.set(replyKey(ctx.guild.id,ctx.args.name),ctx.args.text);await ctx.reply(`Saved. Use your prefix + ${ctx.args.name}.`);},{prefixOnly:true,permission:'ManageGuild'});
c('reply','remove','Remove a custom prefix reply',[str('name','Command name',true,{max:32})],async ctx=>{ctx.store.delete(replyKey(ctx.guild.id,ctx.args.name));await ctx.reply('Custom reply removed.');},{prefixOnly:true,permission:'ManageGuild'});
c('reply','list','List custom prefix replies',[integer('page','Page',1,100000,false)],async ctx=>{const names=ctx.store.list(`custom-reply:${ctx.guild.id}:`).map(x=>x.key.split(':').at(-1)).sort(),page=ctx.args.page??1;await ctx.reply(names.slice((page-1)*25,page*25).join(', ')||'No replies on this page.');},{prefixOnly:true});
add('prefixmenu','Browse prefix-only commands',[integer('page','Page',1,10000,false)],async ctx=>{const page=ctx.args.page??1,list=commands.filter(c=>c.prefixOnly),prefix=ctx.store.config(ctx.guild.id).prefix??'>';await ctx.reply(`PREFIX MENU ${page}/${Math.ceil(list.length/12)}\n`+list.slice((page-1)*12,page*12).map(c=>`${prefix}${c.aliases?.[0]??c.group+' '+c.name} ${c.options.map(o=>o.required?'<'+o.name+'>':'['+o.name+']').join(' ')} — ${c.description}`).join('\n'));});
for(const [name,fn]of Object.entries({reverse:s=>Array.from(s).reverse().join(''),uppercase:s=>s.toUpperCase(),lowercase:s=>s.toLowerCase(),titlecase:s=>s.replace(/\b\w/g,c=>c.toUpperCase()),spaced:s=>Array.from(s).join(' '),mocktext:s=>Array.from(s).map((c,i)=>i%2?c.toUpperCase():c.toLowerCase()).join(''),wordcount:s=>`${s.trim().split(/\s+/).length} words · ${Array.from(s).length} characters`,rot13:s=>s.replace(/[a-z]/gi,c=>String.fromCharCode(c.charCodeAt(0)+(c.toLowerCase()<='m'?13:-13)))}))add(name,'Transform or inspect text',[text()],ctx=>ctx.reply(fn(ctx.args.text)));
for(const [name,items]of Object.entries({fortune:['A small experiment will lead to a big idea.','Your next teammate will surprise you.','Save your progress before the boss fight.'],pep:['You make this lobby better.','Your creativity deserves its own achievement.','You bring the good teammate energy.'],dadjoke:['Why did the computer get cold? It left its Windows open.','I only know 25 letters. I do not know y.','The shovel was a groundbreaking invention.'],quest:['Win a round using a strategy you have never tried.','Help a new member learn a game.','Build something using only three colors.'],wouldyourather:['Fly for ten minutes or teleport once a day?','Explore the ocean or another planet?','Have perfect aim or perfect strategy?'],truth:['What game could you talk about for hours?','What is your funniest gaming mistake?','Which fictional world would you visit?'],dare:['Describe your favorite game using only three words.','Invent a new achievement for this server.','Draw a tiny robot with keyboard characters.'],loot:['Common: Wooden Sword','Rare: Moonstone Bow','Epic: Phoenix Shield','Legendary: Starfall Crown'],pet:['You meet a sleepy fox.','A tiny dragon joins your party.','A pixel cat follows you home.'],boss:['The Lag Dragon appears! Weakness: patience.','The Infinite Loading Screen blocks the path!','The Keyboard Goblin demands a rematch.'],achievement:['Achievement unlocked: Tried Something New','Achievement unlocked: Excellent Teammate','Achievement unlocked: Survived Monday'],vibe:['Cozy lobby vibes','Final boss energy','Side quest enthusiast','Creative mode activated']}))add(name,'Get a random '+name,[],ctx=>ctx.reply(pick(items)));
add('shuffle','Shuffle a list separated by |',[text()],ctx=>{const a=ctx.args.text.split('|').map(s=>s.trim()).filter(Boolean);if(a.length<2)throw Error('Separate at least two choices with |.');for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return ctx.reply(a.join(' → '));});
add('rollmany','Roll several dice',[integer('count','Dice',1,20),integer('sides','Sides',2,1000)],ctx=>{const rolls=Array.from({length:ctx.args.count},()=>randomInt(1,ctx.args.sides+1));return ctx.reply(`${rolls.join(' + ')} = ${rolls.reduce((a,b)=>a+b,0)}`);});
add('secretstart','Start a number guessing round',[],ctx=>{ctx.store.set(`secretguess:${ctx.guild.id}:${ctx.user.id}`,{answer:randomInt(1,101),left:7,expires:Date.now()+300000});return ctx.reply('Guess 1–100 with your prefix + secretguess <number>. Seven attempts; five minutes.');});
add('secretguess','Submit a guess',[integer('number','Guess',1,100)],ctx=>{const key=`secretguess:${ctx.guild.id}:${ctx.user.id}`,r=ctx.store.get(key);if(!r||r.expires<Date.now()){ctx.store.delete(key);throw Error('Start a round with secretstart first.');}r.left--;const won=r.answer===ctx.args.number;if(won||!r.left)ctx.store.delete(key);else ctx.store.set(key,r);return ctx.reply(won?'Correct! You won.':!r.left?`Out of attempts. The answer was ${r.answer}.`:`Try ${ctx.args.number<r.answer?'higher':'lower'}. ${r.left} attempts left.`);});
add('secretstop','End your guessing round',[],ctx=>{ctx.store.delete(`secretguess:${ctx.guild.id}:${ctx.user.id}`);return ctx.reply('Your guessing round ended.');});
