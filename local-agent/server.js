const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');

const HELPER_HOST = process.env.HELPER_HOST || '127.0.0.1';
const HELPER_PORT = Number(process.env.HELPER_PORT || 4318);
const POS_PORT = Number(process.env.POS_PORT || 4173);
const BUILD_DIR = path.resolve(__dirname, '..', 'frontend', 'build');
let posServer = null;

const getLocalAddresses = () => Object.values(os.networkInterfaces())
  .flat()
  .filter((entry) => entry && entry.family === 'IPv4' && !entry.internal)
  .map((entry) => entry.address);

const getAllowedOrigins = () => {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const defaults = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    ...getLocalAddresses().map((address) => `http://${address}:${POS_PORT}`),
  ];
  return new Set([...defaults, ...configured]);
};

const sendJson = (response, statusCode, data) => {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
};

const servePosFile = (request, response) => {
  if (request.method !== 'GET') {
    sendJson(response, 405, { success: false, message: 'The local POS server supports read-only requests.' });
    return;
  }
  const requestedPath = new URL(request.url, 'http://localhost').pathname;
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(requestedPath);
  } catch {
    sendJson(response, 400, { success: false, message: 'Invalid file path.' });
    return;
  }
  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const filePath = path.resolve(BUILD_DIR, relativePath);
  if (filePath !== BUILD_DIR && !filePath.startsWith(`${BUILD_DIR}${path.sep}`)) {
    sendJson(response, 403, { success: false, message: 'Requested file is outside the POS build directory.' });
    return;
  }

  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) {
      const indexPath = path.join(BUILD_DIR, 'index.html');
      if (!fs.existsSync(indexPath)) {
        sendJson(response, 404, { success: false, message: 'POS build not found. Run the frontend build first.' });
        return;
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(indexPath).pipe(response);
      return;
    }
    const extension = path.extname(filePath).toLowerCase();
    const contentTypes = {
      '.css': 'text/css; charset=utf-8',
      '.html': 'text/html; charset=utf-8',
      '.ico': 'image/x-icon',
      '.js': 'application/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.png': 'image/png',
      '.svg': 'image/svg+xml',
      '.webp': 'image/webp',
    };
    response.writeHead(200, {
      'Content-Type': contentTypes[extension] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(filePath).pipe(response);
  });
};

const handleApi = async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (request.method === 'GET' && pathname === '/api/status') {
    sendJson(response, 200, {
      success: true,
      data: {
        localAddresses: getLocalAddresses(),
        serverRunning: Boolean(posServer && posServer.listening),
        serverPort: POS_PORT,
      },
    });
    return;
  }

  if (request.method === 'GET' && pathname === '/api/printers') {
    if (process.platform !== 'win32') {
      sendJson(response, 501, { success: false, message: 'Printer discovery is currently supported on Windows only.' });
      return;
    }
    const command = [
      '$defaultPrinter = Get-CimInstance -ClassName Win32_Printer | Where-Object { $_.Default } | Select-Object -First 1 -ExpandProperty Name;',
      'Get-Printer | Select-Object Name, @{Name="isDefault";Expression={ $_.Name -eq $defaultPrinter }} | ConvertTo-Json -Compress',
    ].join(' ');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { timeout: 8000 }, (error, stdout) => {
      if (error) {
        console.error('Could not enumerate Windows printers:', error);
        const detail = String(error.stderr || '').trim().slice(0, 400);
        sendJson(response, 500, {
          success: false,
          message: `Could not enumerate Windows printers: ${detail || `PowerShell exited with ${error.code || 'an error'}.`}`,
        });
        return;
      }
      try {
        const output = stdout.trim();
        const printers = output ? JSON.parse(output) : [];
        sendJson(response, 200, {
          success: true,
          data: (Array.isArray(printers) ? printers : [printers])
            .filter((printer) => printer && printer.Name)
            .map((printer) => ({ name: printer.Name, isDefault: Boolean(printer.isDefault) })),
        });
      } catch (parseError) {
        sendJson(response, 500, { success: false, message: `Could not parse Windows printer list: ${parseError.message}` });
      }
    });
    return;
  }

  if (request.method === 'POST' && pathname === '/api/server/start') {
    if (posServer && posServer.listening) {
      sendJson(response, 200, { success: true, data: { serverRunning: true, serverPort: POS_PORT } });
      return;
    }
    if (!fs.existsSync(path.join(BUILD_DIR, 'index.html'))) {
      sendJson(response, 400, { success: false, message: 'POS production build not found. Run npm run build in the frontend folder.' });
      return;
    }
    const server = http.createServer(servePosFile);
    server.once('error', (error) => {
      posServer = null;
      sendJson(response, 500, { success: false, message: `Could not start the local POS server: ${error.message}` });
    });
    server.listen(POS_PORT, '0.0.0.0', () => {
      posServer = server;
      sendJson(response, 200, {
        success: true,
        data: { serverRunning: true, serverPort: POS_PORT, localAddresses: getLocalAddresses() },
      });
    });
    return;
  }

  if (request.method === 'POST' && pathname === '/api/server/stop') {
    if (!posServer || !posServer.listening) {
      posServer = null;
      sendJson(response, 200, { success: true, data: { serverRunning: false, serverPort: POS_PORT } });
      return;
    }
    const server = posServer;
    server.close((error) => {
      if (error) {
        sendJson(response, 500, { success: false, message: `Could not stop the local POS server: ${error.message}` });
        return;
      }
      posServer = null;
      sendJson(response, 200, { success: true, data: { serverRunning: false, serverPort: POS_PORT } });
    });
    return;
  }

  sendJson(response, 404, { success: false, message: 'Local helper route not found.' });
};

const helperServer = http.createServer((request, response) => {
  const origin = request.headers.origin;
  const allowedOrigins = getAllowedOrigins();
  if (origin && !allowedOrigins.has(origin)) {
    sendJson(response, 403, { success: false, message: 'This website is not allowed to control the local helper.' });
    return;
  }
  if (origin) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (request.method === 'OPTIONS') {
    response.writeHead(204);
    response.end();
    return;
  }
  handleApi(request, response).catch((error) => {
    console.error('Local helper request failed:', error);
    if (!response.headersSent) sendJson(response, 500, { success: false, message: error.message });
  });
});

helperServer.listen(HELPER_PORT, HELPER_HOST, () => {
  console.log(`CoffeeShot local helper listening on http://${HELPER_HOST}:${HELPER_PORT}`);
});

const shutdown = () => {
  if (posServer && posServer.listening) posServer.close();
  helperServer.close(() => process.exit(0));
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
