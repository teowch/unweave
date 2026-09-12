const http = require('node:http');
const { makeAudio } = require('./audio.cjs');

async function serveAudio() {
  // Multiple inference segments leave an observable interruption point.
  const audio = makeAudio(90);
  const server = http.createServer((request, response) => {
    if (request.url !== '/recovery-tone.wav') {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': audio.length });
    response.end(request.method === 'HEAD' ? undefined : audio);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${server.address().port}/recovery-tone.wav`,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}

module.exports = { serveAudio };
