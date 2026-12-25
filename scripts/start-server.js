// scripts/start-server.js
// Start the Next.js server on a dynamic port if the default is in use

import { spawn } from 'child_process';
import { createRequire } from 'module';
import net from 'net';

const requireFromHere = createRequire(import.meta.url);

const DEFAULT_PORT = 3000;
const MAX_PORT_ATTEMPTS = 10;

async function findAvailablePort(startPort) {
  for (let port = startPort; port < startPort + MAX_PORT_ATTEMPTS; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found between ${startPort} and ${startPort + MAX_PORT_ATTEMPTS - 1}`);
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => resolve(false));
    server.listen({ port }, () => {
      server.close(() => resolve(true));
    });
  });
}

async function startServer() {
  let port;
  const envPort = process.env.PORT ? parseInt(process.env.PORT, 10) : NaN;

  if (!isNaN(envPort) && envPort > 0 && envPort < 65536) {
    port = envPort;
  } else {
    port = await findAvailablePort(DEFAULT_PORT);
  }

  console.log(`Starting server on port ${port}`);

  // Run Next's CLI with this Node binary: no shell, and no reliance on PATH or on
  // the .cmd shim that Windows installs for `next`.
  const nextBin = requireFromHere.resolve('next/dist/bin/next');
  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(port)], {
    stdio: 'inherit',
    env: { ...process.env, PORT: String(port) }
  });

  server.on('exit', (code, signal) => {
    if (code !== 0 && code !== null) {
      console.error(`Server exited with code ${code}`);
      process.exit(code);
    }
    if (signal) {
      console.error(`Server killed by signal ${signal}`);
      process.exit(1);
    }
  });

  server.on('error', (err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

startServer().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});