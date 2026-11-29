import { io, Socket } from 'socket.io-client';
import { API_BASE_URL, getAuthToken, isLocalNetwork } from './api.ts';

let socket: Socket | null = null;
const activeProjectRooms = new Set<string>();

/**
 * Returns the sanitized target Socket.IO URL.
 * - In Development (localhost & mobile on Wi-Fi): Empty string to leverage Vite proxy
 * - In Production: VITE_API_URL or API_BASE_URL (with trailing / and /api stripped), or window.location.origin
 */
export function getSocketUrl(): string {
  if (API_BASE_URL) {
    return API_BASE_URL.replace(/\/api\/?$/, '').replace(/\/$/, '');
  }

  if (isLocalNetwork) return '';

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return '';
}

/**
 * Returns the singleton Socket.IO client instance authenticated via signed JWT token / HttpOnly cookie.
 * Configured with HTTP polling transport to guarantee zero 400 handshake errors across serverless and standard hosting.
 */
export function getSocket(_userId?: string): Socket {
  const socketUrl = getSocketUrl();
  const token = getAuthToken();

  if (!socket) {
    console.log('[Socket] Initializing Socket.IO client (polling transport) pointing to:', socketUrl || '(same origin / local proxy)');
    socket = io(socketUrl, {
      auth: token ? { token } : undefined,
      transports: ['polling'],
      upgrade: false, // Prevent attempted WebSocket upgrades on environments that block WebSockets (like Vercel Serverless)
      withCredentials: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
      timeout: 15000,
    });

    socket.on('connect', () => {
      console.log('[Socket] Connected to server, id:', socket?.id);
      // Re-join all active project rooms upon initial connect or reconnection
      activeProjectRooms.forEach((projectId) => {
        console.log('[Socket] Re-joining project room on connect:', projectId);
        socket?.emit('join:project', { projectId }, (res: any) => {
          console.log('[Socket] Room join response for', projectId, ':', res);
        });
      });
    });

    socket.on('connect_error', (error) => {
      console.warn('[Socket] Connection error:', error.message);
    });
  } else if (token && (socket.auth as any)?.token !== token) {
    socket.auth = { token };
    if (socket.connected) {
      socket.disconnect().connect();
    } else {
      socket.connect();
    }
  }

  return socket;
}

/**
 * Disconnects and resets the singleton Socket.IO client (e.g. on logout or 401).
 */
export function disconnectSocket(): void {
  activeProjectRooms.clear();
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

/**
 * Joins a project room and tracks it so it is automatically re-joined on reconnects.
 */
export function joinProjectRoom(projectId: string, _userId?: string, callback?: (res: any) => void) {
  if (!projectId) return;
  activeProjectRooms.add(projectId);
  const s = getSocket();
  console.log('[Socket] Emitting join:project for room:', projectId);
  s.emit('join:project', { projectId }, (res: any) => {
    console.log('[Socket] join:project response:', res);
    if (callback) callback(res);
  });
}

/**
 * Leaves a project room and untracks it.
 */
export function leaveProjectRoom(projectId: string) {
  if (!projectId) return;
  activeProjectRooms.delete(projectId);
  if (socket) {
    socket.emit('leave:project', { projectId });
  }
}


