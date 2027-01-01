// The name by which the browser inside a Quest 2 asks for pages: the game then takes the small maps, the plain smoothing and 0.8 of the dots (`worn` in src/graphics.js).
export async function asQuest(page) {
  const cdp = await page.createCDPSession();
  await cdp.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; Quest 2) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/156.0.0.0.0 Chrome/148.0.0.0 VR Safari/537.36', platform: 'Linux x86_64',
    userAgentMetadata: { platform: 'Linux', platformVersion: '', architecture: '', model: 'Quest 2', mobile: false, brands: [] } });
}
