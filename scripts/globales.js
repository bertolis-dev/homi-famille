// Deno ne fournit pas toujours ces variables globales de Node.
export { Buffer } from 'node:buffer';
export { default as process } from 'node:process';
export { setImmediate, clearImmediate } from 'node:timers';
