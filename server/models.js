import mongoose from 'mongoose';

export const severities = ['Critical', 'High', 'Medium', 'Low'];
export const statuses = ['Open', 'Investigating', 'Resolved'];
export const categories = ['Infrastructure', 'Database', 'API', 'Deployment', 'Security', 'Other'];

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
});

const eventSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now },
  kind: { type: String, enum: ['Reported', 'Status changed', 'Updated', 'Progress'], required: true },
  message: { type: String, required: true },
});

const incidentSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  description: { type: String, required: true },
  category: { type: String, enum: categories, required: true },
  severity: { type: String, enum: severities, required: true },
  status: { type: String, enum: statuses, default: 'Open' },
  resolutionNotes: { type: String, default: '' },
  resolvedAt: { type: Date, default: null },
  timeline: { type: [eventSchema], default: [], select: false },
}, { timestamps: true, optimisticConcurrency: true });

incidentSchema.index({ owner: 1, createdAt: -1 });

export const User = mongoose.model('User', userSchema);
export const Incident = mongoose.model('Incident', incidentSchema);
