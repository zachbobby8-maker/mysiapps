// SI Player runs on its own domain, while the hosted claim, request and watch
// endpoints live on the BraidMesh deployment. Keep the API explicit so the
// standalone player does not accidentally call missing /api routes locally.
export const BRAIDMESH = 'https://www.braidmesh.com';

globalThis.SI_PLAYER_API = `${BRAIDMESH}/`;
globalThis.SI_PLAYER_HOME = window.location.origin + window.location.pathname;

// App store versions open the site with ?app=android or ?app=ios. Card checkout is hidden there,
// because those stores have their own payment rules for digital goods.
export const IN_APP_STORE = ['android', 'ios'].includes(new URLSearchParams(window.location.search).get('app'));
export const TRIAL_DAYS = 7;

