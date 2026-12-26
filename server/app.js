import express from 'express';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { authentication } from './auth.js';
import { incidents } from './incidents.js';

export function createApp({ secret }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  const { router, requireUser } = authentication(secret);
  app.get('/api/health', (_req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
  });
  app.use('/api/auth', rateLimit({
    windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { message: 'Too many sign-in attempts. Try again later.' },
  }), router);
  app.use('/api/incidents', requireUser, incidents);
  app.use('/api', (_req, res) => res.status(404).json({ message: 'API route not found.' }));

  const dist = fileURLToPath(new URL('../client/dist/', import.meta.url));
  if (existsSync(join(dist, 'index.html'))) {
    app.use(express.static(dist));
  }

  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ZodError) {
      return res.status(400).json({ message: error.issues.map(issue =>
        [issue.path.join('.'), issue.message].filter(Boolean).join(': ')).join('; ') });
    }
    if (error.code === 11000) return res.status(409).json({ message: 'This email is already registered.' });
    if (['VersionError', 'DocumentNotFoundError'].includes(error.name)) {
      return res.status(409).json({ message: 'Incident changed. Refresh and try again.' });
    }
    if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Malformed JSON.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ message: 'Request body is too large.' });
    console.error(error.name);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
  });
  return app;
}
