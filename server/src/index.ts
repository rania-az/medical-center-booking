import express from 'express';
import cors from 'cors';
import { createServer } from 'node:http';
import { config } from './config.js';
import { pool } from './db.js';
import { errorHandler, notFound } from './lib/errors.js';
import { initRealtime } from './realtime.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { appointmentsRouter } from './routes/appointments.js';
import { doctorRouter } from './routes/doctor.js';
import { patientsRouter } from './routes/patients.js';
import { receptionRouter } from './routes/reception.js';

const app = express();
app.use(cors({ origin: config.clientOrigin }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRouter);
app.use('/api', catalogRouter);
app.use('/api/appointments', appointmentsRouter);
app.use('/api/doctor', doctorRouter);
app.use('/api/patients', patientsRouter);
app.use('/api/reception', receptionRouter);

app.use('/api', () => {
  throw notFound('ROUTE_NOT_FOUND');
});
app.use(errorHandler);

const server = createServer(app);
initRealtime(server);

server.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});
