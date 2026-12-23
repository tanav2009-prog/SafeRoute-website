import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Load .env without an extra dependency (Node >= 20.12)
try {
  process.loadEnvFile?.();
} catch {
  // no .env file; rely on real environment variables
}

const app = express();
const PORT = Number(process.env.PORT ?? 8787);
const SERVER_KEY = process.env.GOOGLE_MAPS_SERVER_KEY ?? '';
const ALLOWED = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.disable('x-powered-by');
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self)');
  next();
});

// Tiny in-memory rate limiter (per IP, per minute) to protect the server key's quota
const hits = new Map<string, { count: number; reset: number }>();
function rateLimit(limit: number): express.RequestHandler {
  return (req, res, next) => {
    const now = Date.now();
    const ip = req.ip ?? 'unknown';
    const entry = hits.get(ip);
    if (!entry || entry.reset < now) {
      hits.set(ip, { count: 1, reset: now + 60_000 });
      return next();
    }
    entry.count += 1;
    if (entry.count > limit) {
      res.status(429).json({ error: 'Too many requests' });
      return;
    }
    next();
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, geocodingConfigured: Boolean(SERVER_KEY) });
});

/**
 * Geocoding proxy. The server key never reaches the browser.
 * GET /api/geocode?address=...  or  /api/geocode?latlng=lat,lng
 */
app.get('/api/geocode', rateLimit(30), async (req, res) => {
  if (!SERVER_KEY) {
    res.status(503).json({ error: 'GOOGLE_MAPS_SERVER_KEY is not configured' });
    return;
  }
  const address = typeof req.query.address === 'string' ? req.query.address.slice(0, 200) : '';
  const latlng = typeof req.query.latlng === 'string' ? req.query.latlng : '';
  if (!address && !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(latlng)) {
    res.status(400).json({ error: 'Provide address or latlng' });
    return;
  }
  const params = new URLSearchParams({ key: SERVER_KEY });
  if (address) params.set('address', address);
  else params.set('latlng', latlng);

  try {
    const upstream = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params}`);
    const data = (await upstream.json()) as { status?: string; results?: unknown[] };
    if (data.status === 'OVER_QUERY_LIMIT') {
      res.status(429).json({ error: 'Upstream quota reached' });
      return;
    }
    // Only forward results/status, never request URLs (which contain the key)
    res.json({ status: data.status, results: data.results ?? [] });
  } catch {
    res.status(502).json({ error: 'Upstream request failed' });
  }
});

// Serve the built client in production
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
app.use(express.static(dist));
app.get(/^\/(?!api\/).*/, (_req, res, next) => {
  res.sendFile(path.join(dist, 'index.html'), (err) => err && next());
});

app.listen(PORT, () => {
  console.log(`SafeRoute server listening on http://localhost:${PORT}`);
});
