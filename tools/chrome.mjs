// Chrome for the checks, on every machine. Use it in place of puppeteer-core:   import puppeteer from '../chrome.mjs';
// On the Mac it changes nothing. Elsewhere it puts in this machine's Chrome and its own way to the graphics chip. CHROME=<path> names another one.
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
const { platform, env } = process,
  found = [env.CHROME, ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).map(d => d + '/Google/Chrome/Application/chrome.exe'), '/usr/bin/google-chrome'].find(
    f => f && existsSync(f),
  );
const launch = o =>
  puppeteer.launch({
    ...o,
    executablePath: found,
    // two graphics chips in one machine: take the fast one
    args: [...(o.args ?? []).filter(a => a !== '--use-angle=metal'), '--force_high_performance_gpu'],
  });
const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export default platform === 'darwin' ? { ...puppeteer, launch: o => puppeteer.launch({ executablePath: env.CHROME ?? mac, ...o }) } : { ...puppeteer, launch };
