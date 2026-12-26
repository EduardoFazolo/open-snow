/** ?light=new: the light of the snow as it was traced (docs/SNOW_LIGHT.md). Read once, because the game rewrites its address. */
export const lightNew = typeof location !== 'undefined' && new URLSearchParams(location.search).get('light') === 'new';
