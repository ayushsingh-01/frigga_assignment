import mongoose from 'mongoose';
import { createApp } from './app.js';
import { User } from './models.js';

const { MONGODB_URI, JWT_SECRET, PORT = 3000 } = process.env;
if (!MONGODB_URI || !JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('Set MONGODB_URI and a JWT_SECRET with at least 32 characters.');
}

await mongoose.connect(MONGODB_URI);
await User.init();
const server = createApp({ secret: JWT_SECRET }).listen(PORT, () => console.log('IncidentHub listening on port ' + PORT));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(async () => {
    await mongoose.disconnect();
    process.exitCode = 0;
  }));
}
