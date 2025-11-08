import 'dotenv/config';
import http from 'http';
import app from './app.js';
import { initializeSocketServer } from './server/socket.js';

const PORT = Number(process.env.PORT || 3000);

const server = http.createServer(app);
initializeSocketServer(server);

server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

process.on('SIGTERM', () => {
  server.close(() => {
    process.exit(0);
  });
});

