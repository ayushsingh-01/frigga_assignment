import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from './app.js';
import { Incident, User } from './models.js';

let mongo;
const app = request(createApp({ secret: 'a-test-secret-that-is-at-least-32-characters' }));
const credentials = { name: 'On-call engineer', email: 'engineer@example.test', password: 'example-password' };
const reporter = { title: 'API returns 503', description: 'Checkout cannot read the inventory API.', category: 'API', severity: 'Critical' };
const authorized = (call, token) => call.set('Authorization', 'Bearer ' + token);
const register = body => app.post('/api/auth/register').send(body);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.init();
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('authentication', () => {
  it('validates credentials, hashes passwords and protects incident endpoints', async () => {
    await register({ ...credentials, password: 'short' }).expect(400);
    const { body } = await register(credentials).expect(201);
    expect(body.user).toMatchObject({ email: credentials.email, name: credentials.name });
    expect(body.user).not.toHaveProperty('passwordHash');
    const user = await User.findById(body.user.id).select('+passwordHash');
    expect(user.passwordHash).not.toBe(credentials.password);
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
    await register({ ...credentials, email: credentials.email.toUpperCase() }).expect(409);
    await app.post('/api/auth/login').send({ ...credentials, password: 'wrong' }).expect(401);
    const login = await app.post('/api/auth/login').send(credentials).expect(200);
    expect(login.body.user.id).toBe(body.user.id);
    await app.get('/api/incidents').expect(401);
    await authorized(app.get('/api/incidents'), 'invalid-token').expect(401);
    await app.get('/api/health').expect(200, { status: 'ok' });
  });
});

describe('incidents', () => {
  it('persists the full lifecycle, prevents cross-account access, and updates analytics', async () => {
    const owner = (await register({ ...credentials, email: 'owner@example.test' }).expect(201)).body;
    const other = (await register({ ...credentials, email: 'other@example.test' }).expect(201)).body;
    const call = (method, path = '', token = owner.token) => authorized(app[method]('/api/incidents' + path), token);
    const analytics = async () => (await call('get', '/analytics').expect(200)).body;
    expect(await analytics()).toMatchObject({ total: 0, averageResolutionMs: null });
    await call('post').send({ ...reporter, severity: 'Urgent' }).expect(400);
    const { body: created } = await call('post').send(reporter).expect(201);
    const path = '/' + created._id;
    expect(created.status).toBe('Open');
    expect(created.timeline[0].kind).toBe('Reported');
    expect(await analytics()).toMatchObject({ total: 1, active: 1, critical: 1, resolved: 0 });
    await call('get', '/invalid').expect(400);
    for (const method of ['get', 'patch', 'delete']) await call(method, path, other.token).expect(404);
    await call('post', path + '/notes', other.token).send({ message: 'Unauthorized note' }).expect(404);
    expect((await call('get', '', other.token).expect(200)).body.total).toBe(0);
    expect((await call('get', '/analytics', other.token).expect(200)).body.total).toBe(0);
    await call('patch', path).send({ status: 'Resolved' }).expect(400);
    await call('patch', path).send({ resolutionNotes: 'Too soon' }).expect(400);
    await call('patch', path).send({ status: 'Investigating', title: 'Inventory API returns 503' }).expect(200);
    await call('post', path + '/notes').send({ message: 'Traced the failure to a rollout.' }).expect(201);
    const resolved = await call('patch', path).send({ status: 'Resolved', resolutionNotes: 'Rolled back the deployment.' }).expect(200);
    expect(resolved.body.timeline.map(event => event.kind)).toEqual([
      'Reported', 'Updated', 'Status changed', 'Progress', 'Status changed', 'Updated',
    ]);
    const persisted = await Incident.findById(created._id).select('+timeline');
    expect(persisted.resolvedAt).toBeInstanceOf(Date);
    expect(persisted.resolutionNotes).toBe('Rolled back the deployment.');
    expect(persisted.timeline).toHaveLength(6);
    const result = await call('get', '?search=inventory&status=Resolved&severity=Critical&category=API').expect(200);
    expect(result.body.total).toBe(1);
    expect(result.body.items[0]).not.toHaveProperty('timeline');
    expect((await call('get', '?search=.*').expect(200)).body.total).toBe(0);
    await call('get', '?page=0').expect(400);
    expect(await analytics()).toMatchObject({ total: 1, active: 0, critical: 0, resolved: 1, averageResolutionMs: expect.any(Number) });
    const reopened = await call('patch', path).send({ status: 'Open' }).expect(200);
    expect(reopened.body).toMatchObject({ resolvedAt: null, resolutionNotes: '' });
    expect(reopened.body.timeline.at(-2).message).toContain('Rolled back');
    await call('delete', path).expect(204);
    await call('get', path).expect(404);
    expect(await Incident.findById(created._id)).toBeNull();
    expect((await analytics()).total).toBe(0);
  });

  it('paginates results and rejects malformed JSON', async () => {
    const { token, user } = (await register({ ...credentials, email: 'pagination@example.test' }).expect(201)).body;
    await Incident.insertMany(Array.from({ length: 12 }, (_, index) => ({
      ...reporter, owner: user.id, title: 'Incident ' + index, createdAt: new Date(2026, 0, index + 1),
    })));
    const result = await authorized(app.get('/api/incidents?page=2'), token).expect(200);
    expect(result.body.items.map(item => item.title)).toEqual(['Incident 1', 'Incident 0']);
    expect(result.body.total).toBe(12);
    const filtered = await authorized(app.get('/api/incidents?page=2&search=Incident%2011'), token).expect(200);
    expect(filtered.body.page).toBe(1);
    expect(filtered.body.items.map(item => item.title)).toEqual(['Incident 11']);
    const empty = await authorized(app.get('/api/incidents?page=3&status=Resolved'), token).expect(200);
    expect(empty.body).toEqual({ items: [], total: 0, page: 1, pageSize: 10 });
    await authorized(app.post('/api/incidents'), token).type('json').send('{bad').expect(400, { message: 'Malformed JSON.' });
  });
});
