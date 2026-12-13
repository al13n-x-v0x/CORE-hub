// Loader: the startup command downloads this file, and it fetches the rest of the runtime.
import {writeFileSync} from 'node:fs';
const pin='2619a9b79302891420f451a70e8158c0a51eee6a';
const base=`https://raw.githubusercontent.com/al13n-x-v0x/CORE-hub/${pin}/src/`;
const grab=async name=>{const res=await fetch(base+name);if(!res.ok)throw new Error(`Cannot download ${name} (HTTP ${res.status}).`);return res.text();};
writeFileSync(new URL('./eventlog.js',import.meta.url),await grab('eventlog.js'));
writeFileSync(new URL('./runtime.body.js',import.meta.url),await grab('runtime.js'));
export const {start}=await import('./runtime.body.js');
