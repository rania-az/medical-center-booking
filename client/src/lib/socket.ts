import { io, type Socket } from 'socket.io-client';

/**
 * One shared Socket.IO connection for the whole app.
 * Re-created when the logged-in user changes so the server can put us in the right rooms.
 */
let socket: Socket | null = null;
let currentToken: string | null = null;

export function connectSocket(token: string | null): Socket {
  if (socket && token === currentToken) return socket;
  socket?.disconnect();
  currentToken = token;
  socket = io({ auth: token ? { token } : {}, transports: ['websocket', 'polling'] });
  return socket;
}

export function getSocket(): Socket {
  return socket ?? connectSocket(currentToken);
}
