// Loader: the startup command downloads this file, and it fetches the rest of the runtime.
import {writeFileSync} from 'node:fs';
const pin='aa1906b9180b5f47ca761f313485dc17f8e282c3';
const base=`https://raw.githubusercontent.com/al13n-x-v0x/CORE-hub/${pin}/src/`;
const grab=async name=>{const res=await fetch(base+name);if(!res.ok)throw new Error(`Cannot download ${name} (HTTP ${res.status}).`);return res.text();};
writeFileSync(new URL('./eventlog.js',import.meta.url),await grab('eventlog.js'));
writeFileSync(new URL('./runtime.body.js',import.meta.url),await grab('runtime.js'));
export const {start}=await import('./runtime.body.js');
