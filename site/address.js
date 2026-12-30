// Where the pages lie. In this folder they are called as their files are, and the game has the front door; put online (tools/publish.mjs) the front page has it, and the game lies at /play.
// Read by vite in the browser's code, and by node where the front page is written (vite.config.js).
const e = import.meta.env ?? globalThis.process?.env ?? {};
export const HOME = e.VITE_HOME ?? '/home.html',
  GAME = e.VITE_GAME ?? '/',
  MAP = e.VITE_MAP ?? '/map.html';
