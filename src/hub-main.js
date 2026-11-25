// The landing page links the three pages. The simulator needs a local, prepared experience and is not part of the production
// build, so its card only shows when running the development server.
if (!import.meta.env.DEV) document.getElementById('simulator-card').hidden = true;
