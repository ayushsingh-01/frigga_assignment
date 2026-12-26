import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Incident, categories, severities, statuses } from './models.js';

const fields = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(4000),
  category: z.enum(categories),
  severity: z.enum(severities),
});
const status = z.enum(statuses);
const note = z.string().trim().min(1).max(2000);
const changes = fields.partial().extend({ status: status.optional(), resolutionNotes: note.optional() }).strict()
  .refine(value => Object.keys(value).length > 0, 'Provide at least one field to update');
const filters = z.object({
  search: z.string().trim().max(120).optional(),
  status: status.optional(),
  severity: z.enum(severities).optional(),
  category: z.enum(categories).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});

export const incidents = Router();

incidents.get('/', async (req, res) => {
  const { search, page: requestedPage, ...selected } = filters.parse(req.query);
  const query = { owner: req.userId, ...selected };
  if (search) {
    const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ title: pattern }, { description: pattern }];
  }
  const pageSize = 10;
  const total = await Incident.countDocuments(query);
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / pageSize)));
  const items = await Incident.find(query).sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * pageSize).limit(pageSize).lean();
  res.json({ items, total, page, pageSize });
});

incidents.get('/analytics', async (req, res) => {
  const [result] = await Incident.aggregate([
    { $match: { owner: new mongoose.Types.ObjectId(req.userId) } },
    { $facet: {
      severity: [{ $group: { _id: '$severity', count: { $sum: 1 } } }],
      status: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
      activeCritical: [{ $match: { severity: 'Critical', status: { $ne: 'Resolved' } } }, { $count: 'count' }],
      resolution: [{ $match: { status: 'Resolved', resolvedAt: { $type: 'date' } } },
        { $group: { _id: null, averageMs: { $avg: { $subtract: ['$resolvedAt', '$createdAt'] } } } }],
    } },
  ]);
  const counts = (labels, rows) => labels.map(name => ({ name, count: rows.find(row => row._id === name)?.count ?? 0 }));
  const byStatus = counts(statuses, result.status);
  const total = byStatus.reduce((sum, row) => sum + row.count, 0);
  const resolved = byStatus.find(row => row.name === 'Resolved').count;
  res.json({ total, active: total - resolved, critical: result.activeCritical[0]?.count ?? 0, resolved,
    bySeverity: counts(severities, result.severity), byStatus, averageResolutionMs: result.resolution[0]?.averageMs ?? null });
});

incidents.post('/', async (req, res) => {
  const incident = await Incident.create({
    ...fields.strict().parse(req.body), owner: req.userId,
    timeline: [{ kind: 'Reported', message: 'Incident opened.' }],
  });
  res.status(201).json(incident);
});

incidents.param('id', async (req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ message: 'Invalid incident ID.' });
  req.incident = await Incident.findOne({ _id: id, owner: req.userId }).select('+timeline');
  if (!req.incident) return res.status(404).json({ message: 'Incident not found.' });
  next();
});

incidents.get('/:id', (req, res) => res.json(req.incident));

incidents.patch('/:id', async (req, res) => {
  const incident = req.incident;
  const { status: nextStatus = incident.status, resolutionNotes, ...details } = changes.parse(req.body);
  const previousStatus = incident.status;
  if (nextStatus === 'Resolved' && !(resolutionNotes ?? incident.resolutionNotes)) {
    return res.status(400).json({ message: 'Add resolution notes before resolving an incident.' });
  }
  if (nextStatus !== 'Resolved' && resolutionNotes !== undefined) {
    return res.status(400).json({ message: 'Resolution notes require Resolved status.' });
  }
  const updated = Object.entries(details).filter(([key, value]) => incident[key] !== value);
  incident.set(Object.fromEntries(updated));
  if (updated.length) {
    incident.timeline.push({ kind: 'Updated', message: 'Changed ' + updated.map(([key]) => key).join(', ') + '.' });
  }
  if (nextStatus !== previousStatus) {
    incident.status = nextStatus;
    incident.resolvedAt = nextStatus === 'Resolved' ? new Date() : null;
    incident.resolutionNotes = '';
    incident.timeline.push({ kind: 'Status changed', message: previousStatus + ' → ' + nextStatus });
  }
  if (resolutionNotes !== undefined && resolutionNotes !== incident.resolutionNotes) {
    incident.resolutionNotes = resolutionNotes;
    incident.timeline.push({ kind: 'Updated', message: 'Resolution recorded: ' + resolutionNotes });
  }
  await incident.save();
  res.json(incident);
});

incidents.post('/:id/notes', async (req, res) => {
  const { message } = z.object({ message: note }).strict().parse(req.body);
  req.incident.timeline.push({ kind: 'Progress', message });
  await req.incident.save();
  res.status(201).json(req.incident);
});

incidents.delete('/:id', async (req, res) => {
  const { deletedCount } = await Incident.deleteOne({ _id: req.incident.id, owner: req.userId, __v: req.incident.__v });
  if (!deletedCount) return res.status(409).json({ message: 'Incident changed. Refresh and try again.' });
  res.status(204).end();
});
