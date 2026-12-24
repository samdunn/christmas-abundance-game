// Stops that are being built. A name in here keeps the stop, its sleigh and its Santa out of the game everywhere; take it out and all three are there.
export const SOON = [];
export const here = (id) => !SOON.includes(id) || typeof location !== 'undefined' && new URLSearchParams(location.search).has('soon');
