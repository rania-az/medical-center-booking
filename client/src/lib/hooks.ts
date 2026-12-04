import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { getSocket } from './socket';

/** Fetch JSON from the API; re-runs when `path` changes. `path = null` skips the request. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(!!path);
  const requestId = useRef(0);

  const load = useCallback(
    async (silent = false) => {
      if (!path) return;
      const id = ++requestId.current;
      if (!silent) setLoading(true);
      try {
        const result = await api.get<T>(path);
        if (id === requestId.current) {
          setData(result);
          setError(null);
        }
      } catch (err) {
        if (id === requestId.current) setError(err);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [path],
  );

  useEffect(() => {
    load();
  }, [load]);

  /** reload without showing the loading spinner */
  const refresh = useCallback(() => load(true), [load]);
  return { data, setData, error, loading, reload: load, refresh };
}

/** Subscribe to a Socket.IO event for the lifetime of the component */
export function useSocketEvent<T>(event: string, handler: (payload: T) => void) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    const socket = getSocket();
    const listener = (payload: T) => handlerRef.current(payload);
    socket.on(event, listener);
    return () => {
      socket.off(event, listener);
    };
  }, [event]);
}

/** Whether the real-time connection is up */
export function useSocketConnected() {
  const [connected, setConnected] = useState(() => getSocket().connected);
  useEffect(() => {
    const socket = getSocket();
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    setConnected(socket.connected);
    socket.on('connect', on);
    socket.on('disconnect', off);
    return () => {
      socket.off('connect', on);
      socket.off('disconnect', off);
    };
  }, []);
  return connected;
}

/** Join the public room of a doctor so we receive `availability:changed` for them */
export function useWatchDoctor(doctorId: number | null) {
  useEffect(() => {
    if (!doctorId) return;
    const socket = getSocket();
    const join = () => socket.emit('watch:doctor', doctorId);
    join();
    socket.on('connect', join); // re-join after reconnects
    return () => {
      socket.off('connect', join);
      socket.emit('unwatch:doctor', doctorId);
    };
  }, [doctorId]);
}
