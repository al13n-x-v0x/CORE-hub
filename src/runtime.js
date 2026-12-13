// Loader: the startup command downloads this file, and it fetches the runtime body.
import {writeFileSync} from 'node:fs';
const pin='2619a9b79302891420f451a70e8158c0a51eee6a';
const base=`https://raw.githubusercontent.com/al13n-x-v0x/CORE-hub/${pin}/src/`;
const grab=async name=>{const res=await fetch(base+name);return res.ok?res.text():null;};
const log=await grab('eventlog.js');
if(log)writeFileSync(new URL('./eventlog.js',import.meta.url),log);
const body=await grab('runtime.js');
if(!body)throw new Error('Cannot download the runtime body from GitHub.');
writeFileSync(new URL('./runtime.body.js',import.meta.url),body);
export const {start}=await import('./runtime.body.js');
