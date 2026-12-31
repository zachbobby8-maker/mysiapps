// SI Player and its API are deployed from the same Vercel project.
// Keeping the API same-origin works on the production domain, Vercel previews,
// and avoids depending on the older BraidMesh deployment.
export const BRAIDMESH = window.location.origin;

globalThis.SI_PLAYER_API = `${window.location.origin}/`;
globalThis.SI_PLAYER_HOME = window.location.origin + window.location.pathname;

// App store versions open the site with ?app=android or ?app=ios. Card checkout is hidden there,
// because those stores have their own payment rules for digital goods.
export const IN_APP_STORE = ['android', 'ios'].includes(new URLSearchParams(window.location.search).get('app'));
export const TRIAL_DAYS = 7;
