import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';

try {
  loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/scoring.js', ['scoring.js', 'text/javascript; charset=utf-8']],
  ['/navigation.js', ['navigation.js', 'text/javascript; charset=utf-8']]
]);

http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/config.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`window.SAFEROUTE_CONFIG = ${JSON.stringify({ mapsKey: process.env.VITE_GOOGLE_MAPS_API_KEY || '' }).replace(/</g, '\\u003c')};`);
    return;
  }
  const file = files.get(path);
  if (!file) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  try {
    const body = await readFile(new URL(file[0], import.meta.url));
    res.writeHead(200, { 'Content-Type': file[1], 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  } catch {
    res.writeHead(500);
    res.end('Unable to load application');
  }
}).listen(Number(process.env.PORT) || 3000, () => console.log(`SafeRoute running on http://localhost:${process.env.PORT || 3000}`));
