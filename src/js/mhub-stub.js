/* If mhub.js did not load, behave like a plain website instead of crashing. */
if (!window.mhub) window.mhub = { ready: Promise.resolve(false), hosted: false, fetch: function (u, o) { return fetch(u, o); } };
