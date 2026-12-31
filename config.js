// The one setting for this site: the address of your BraidMesh site, exactly as the
// browser shows it, with no slash at the end. braidmesh.com opens as www.braidmesh.com,
// so the www one is used here and in vercel.json (2 places).
export const BRAIDMESH = 'https://www.braidmesh.com';

const ready = /^https:\/\/[a-z0-9.-]+\/*$/.test(BRAIDMESH); // false until the address is filled in
globalThis.SI_PLAYER_API = ready ? `${BRAIDMESH.replace(/\/+$/, '')}/` : '';
globalThis.SI_PLAYER_HOME = window.location.origin + window.location.pathname;

// App store versions open the site with ?app=android or ?app=ios. Card checkout is hidden there,
// because those stores have their own payment rules for digital goods.
export const IN_APP_STORE = ['android', 'ios'].includes(new URLSearchParams(window.location.search).get('app'));
export const TRIAL_DAYS = 7;
