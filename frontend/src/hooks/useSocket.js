import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

const BACKEND_SOCKET_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

export const useSocket = () => {
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;

    let active = true;
    const socketInstance = io(BACKEND_SOCKET_URL, {
      auth: { token },
      reconnectionAttempts: 5,
      reconnectionDelay: 2000,
    });

    socketInstance.on('connect', () => {
      console.log('Socket connected:', socketInstance.id);
    });

    socketInstance.on('connect_error', (err) => {
      console.error('Socket connection error:', err.message);
    });

    Promise.resolve().then(() => {
      if (active) setSocket(socketInstance);
    });

    return () => {
      active = false;
      socketInstance.disconnect();
    };
  }, []);

  return socket;
};
