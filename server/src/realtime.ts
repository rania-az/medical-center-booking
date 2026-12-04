import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { config } from './config.js';
import { verifyToken } from './lib/auth.js';

/**
 * Real-time layer (Socket.IO).
 *
 * Rooms:
 *  - `doctor:<id>`        anyone viewing that doctor's calendar (public, availability only)
 *  - `staff:reception`    logged-in secretaries
 *  - `staff:doctor:<id>`  the doctor themself
 *  - `user:<id>`          a logged-in user (e.g. patient notified of a cancellation)
 */
let io: Server | null = null;

export function initRealtime(server: HttpServer) {
  io = new Server(server, { cors: { origin: config.clientOrigin } });

  io.on('connection', (socket) => {
    const token = socket.handshake.auth?.token as string | undefined;
    const user = token ? verifyToken(token) : null;
    if (user) {
      socket.join(`user:${user.id}`);
      if (user.role === 'secretary') socket.join('staff:reception');
      if (user.role === 'doctor') socket.join(`staff:doctor:${user.id}`);
    }

    socket.on('watch:doctor', (doctorId: unknown) => {
      if (Number.isInteger(doctorId)) socket.join(`doctor:${doctorId}`);
    });
    socket.on('unwatch:doctor', (doctorId: unknown) => {
      if (Number.isInteger(doctorId)) socket.leave(`doctor:${doctorId}`);
    });
  });
}

export interface AppointmentChange {
  type: 'booked' | 'cancelled' | 'completed';
  appointmentId: number;
  doctorId: number;
  date: string; // YYYY-MM-DD
  patientUserId?: number | null;
}

/** Broadcast that a slot was taken/freed so every open calendar refreshes instantly. */
export function notifyAppointmentChange(change: AppointmentChange) {
  if (!io) return;
  const { doctorId, date, type, appointmentId, patientUserId } = change;
  io.to(`doctor:${doctorId}`).emit('availability:changed', { doctorId, date });
  io.to('staff:reception').to(`staff:doctor:${doctorId}`).emit('appointments:changed', { type, appointmentId, doctorId, date });
  if (patientUserId) io.to(`user:${patientUserId}`).emit('appointments:changed', { type, appointmentId, doctorId, date });
}
