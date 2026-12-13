// Loader: downloads the runtime body and the patch module, applies the patches, then starts.
import {writeFileSync} from 'node:fs';
const PIN = '2619a9b79302891420f451a70e8158c0a51eee6a';
const RAW = 'https://raw.githubusercontent.com/al13n-x-v0x/CORE-hub/';
const grab = async url => {
  const res = await fetch(url + '?v=' + Date.now());
  return res.ok ? res.text() : null;
};
const write = async (name, url) => {
  const text = await grab(url);
  if (!text) throw new Error('Cannot download ' + name + ' from GitHub.');
  writeFileSync(new URL('./' + name, import.meta.url), text);
};
await write('eventlog.js', RAW + 'live/src/eventlog.js');
await write('runtime.patch.js', RAW + 'live/src/runtime.patch.js');
const body = await grab(RAW + PIN + '/src/runtime.js');
if (!body) throw new Error('Cannot download the runtime body from GitHub.');
const { patchRuntime } = await import('./runtime.patch.js');
writeFileSync(new URL('./runtime.body.js', import.meta.url), patchRuntime(body));
export const { start } = await import('./runtime.body.js');
