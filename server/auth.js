import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from './models.js';

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).refine(value => Buffer.byteLength(value) <= 72, 'Use at most 72 password bytes'),
});
const registration = credentials.extend({
  name: z.string().trim().min(2).max(80),
  password: credentials.shape.password.refine(value => value.length >= 8, 'Use at least 8 characters'),
});

export function authentication(secret) {
  const router = Router();
  function session(user) {
    const profile = { id: user.id, name: user.name, email: user.email };
    return { user: profile, token: jwt.sign({}, secret, { subject: profile.id, algorithm: 'HS256', expiresIn: '8h' }) };
  }

  router.post('/register', async (req, res) => {
    const { name, email, password } = registration.parse(req.body);
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
    res.status(201).json(session(user));
  });

  router.post('/login', async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }
    res.json(session(user));
  });

  function requireUser(req, res, next) {
    const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    try {
      req.userId = jwt.verify(token, secret, { algorithms: ['HS256'] }).sub;
    } catch {
      return res.status(401).json({ message: 'Sign in to continue.' });
    }
    next();
  }

  return { router, requireUser };
}
