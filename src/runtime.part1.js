import { Client, GatewayIntentBits as I, Options, Events, MessageFlags, Partials, AuditLogEvent } from 'discord.js';
import { createServer } from 'node:http';
import { commands, parsePrefix, allowed } from './registry.js';
import { Store } from './store.js';
import { component, tick, memberJoined, moderateMessage } from './features.js';
import { extraComponent, extraMessage, extraTick, syncLevels, applyPresence, guardEvent } from './extras.js';
import { autoChat } from './autochat.js';
import {stickyMessage,stickyTick} from './sticky.js';
import {commandsBlocked,alwaysAllowed,replyKey} from './prefix-plus.js';
import {counterTick} from './counters.js';
import {arcadeComponent} from './arcade.js';
import {collectComponent} from './collect.js';
import {inviteComponent,inviteCreated,inviteDeleted,inviteJoined,inviteTick,primeInvites} from './invites.js';
import {takeSnapshot} from './recovery.js';
import {embed} from './ui.js';
const cutField=(value,max=1024)=>{if(value===undefined||value===null||value==='')return null;const text=String(value);return text.length>max?`${text.slice(0,max-1)}…`:text;};
export function logChannel(store,guild){const id=store.config(guild.id)?.logs;if(!id)return null;const channel=guild.channels.cache.get(id)??null;return channel?.isTextBased()?channel:null;}
export async function logEvent(store,guild,title,fields=[]){const channel=logChannel(store,guild);if(!channel)return;const clean=fields.map(field=>({name:field.name,value:cutField(field.value),inline:!!field.inline})).filter(field=>field.value).slice(0,25);const card=embed(title,clean.length?'\u200b':'No details.');if(clean.length)card.addFields(clean);await channel.send({embeds:[card],allowedMentions:{parse:[]}}).catch(()=>{});}
export async function deletedBy(guild,channelId,messageId){try{const logs=await guild.fetchAuditLogs({type:AuditLogEvent.MessageDelete,limit:6});const entry=logs.entries.find(item=>item.target?.id===messageId&&(!item.extra?.channel?.id||item.extra.channel.id===channelId));return entry?.executor?`<@${entry.executor.id}> (${entry.executor.tag??entry.executor.username})`:null;}catch{return null;}}
