// Starts Stockfish in this Worker and tells the page when it crashes (lib/engine/browser-engine.ts).
// A search is a promise inside Stockfish's own script, and a browser tells the page about an error in
// a Worker but not about a promise that fails there: the page would wait for the move for ever.
self.addEventListener('unhandledrejection', (event) => {
  setTimeout(() => {
    throw event.reason;
  });
});
// Stockfish starts its search threads from this script too, and marks them after the comma.
const thread = self.location.hash.split(',')[1] === 'worker';
importScripts(`/engine/${thread ? 'stockfish-18-lite' : self.name}.js`);
