const { app, BrowserWindow, Menu, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const APP_TITLE = 'Ste Zitouni Frères - Gestion Stock & Facturation (ZitouniPDA)';
const PREFERRED_PORTS = [17845, 17846, 17847, 0];
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const ICON_PATH = path.resolve(__dirname, '..', 'build', 'icon.ico');
const FALLBACK_ICON_PATH = path.resolve(__dirname, '..', 'build', 'icon.png');
const DIST_ICON_PATH = path.resolve(DIST_DIR, 'pwa-512x512.png');

function resolveAppIcon() {
  if (fs.existsSync(ICON_PATH)) return ICON_PATH;
  if (fs.existsSync(FALLBACK_ICON_PATH)) return FALLBACK_ICON_PATH;
  if (fs.existsSync(DIST_ICON_PATH)) return DIST_ICON_PATH;
  return undefined;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

let mainWindow = null;
let servers = [];

function resolveSafeFilePath(urlPath) {
  let cleanPath = '/';
  try {
    cleanPath = decodeURIComponent((urlPath || '/').split('?')[0].split('#')[0]);
  } catch {
    return null;
  }
  if (cleanPath === '/' || cleanPath === '') {
    cleanPath = '/index.html';
  }
  const candidate = path.resolve(DIST_DIR, '.' + cleanPath);
  if (candidate !== DIST_DIR && !candidate.startsWith(DIST_DIR + path.sep)) {
    return null;
  }
  return candidate;
}

function handleStaticRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let filePath = resolveSafeFilePath(req.url);
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  // SPA fallback: if requested path doesn't exist or is a directory, serve index.html
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    const ext = path.extname(filePath);
    if (ext && ext !== '.html') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    filePath = path.join(DIST_DIR, 'index.html');
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(content);
    }
  });
}

function listenOnHost(host, port) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(handleStaticRequest);
    srv.once('error', reject);
    srv.listen(port, host, () => {
      srv.removeListener('error', reject);
      const addr = srv.address();
      resolve({ server: srv, port: typeof addr === 'object' && addr ? addr.port : port });
    });
  });
}

async function startLocalServer() {
  for (const candidatePort of PREFERRED_PORTS) {
    try {
      const ipv4 = await listenOnHost('127.0.0.1', candidatePort);
      servers.push(ipv4.server);

      // Best-effort loopback IPv6 listener so http://localhost resolves immediately on Windows
      try {
        const ipv6 = await listenOnHost('::1', ipv4.port);
        servers.push(ipv6.server);
      } catch {
        // IPv6 loopback optional
      }
      return `http://localhost:${ipv4.port}`;
    } catch {
      // Try next port
    }
  }
  throw new Error('Impossible de démarrer le serveur local intégré.');
}

function stopLocalServers() {
  for (const srv of servers) {
    try {
      srv.close();
    } catch {
      // Ignore close errors
    }
  }
  servers = [];
}

function isAllowedInAppPopup(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank') return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'blob:' || parsed.protocol === 'data:') return true;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (host === 'console.firebase.google.com') return false;
    return (
      host === 'accounts.google.com' ||
      host === 'accounts.youtube.com' ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.web.app') ||
      host.endsWith('.googleapis.com') ||
      host.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

function buildAppMenu(win) {
  const template = [
    {
      label: 'Fichier',
      submenu: [
        {
          label: 'Imprimer (Ctrl+P)',
          accelerator: 'CmdOrCtrl+P',
          click: () => win.webContents.print({ silent: false, printBackground: true }),
        },
        {
          label: 'Actualiser',
          accelerator: 'CmdOrCtrl+R',
          click: () => win.webContents.reload(),
        },
        { type: 'separator' },
        {
          label: 'Quitter',
          accelerator: 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'Édition',
      submenu: [
        { role: 'undo', label: 'Annuler' },
        { role: 'redo', label: 'Rétablir' },
        { type: 'separator' },
        { role: 'cut', label: 'Couper' },
        { role: 'copy', label: 'Copier' },
        { role: 'paste', label: 'Coller' },
        { role: 'selectAll', label: 'Tout sélectionner' },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { role: 'resetZoom', label: 'Zoom normal (100%)' },
        { role: 'zoomIn', label: 'Agrandir' },
        { role: 'zoomOut', label: 'Réduire' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Plein écran' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(appUrl) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 420,
    minHeight: 600,
    title: APP_TITLE,
    backgroundColor: '#020617',
    icon: resolveAppIcon(),
    autoHideMenuBar: false,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  buildAppMenu(mainWindow);

  // Ensure JSON, CSV, HTML, and ZIP downloads save reliably on Windows with exact filename
  mainWindow.webContents.session.on('will-download', (_event, item) => {
    const fileName = item.getFilename() || 'telechargement';
    const downloadsDir = app.getPath('downloads');
    item.setSaveDialogOptions({
      title: 'Enregistrer le fichier',
      defaultPath: path.join(downloadsDir, fileName),
    });
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) {
      mainWindow.maximize();
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedInAppPopup(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
          },
        },
      };
    }
    if (url && (url.startsWith('https://') || url.startsWith('http://'))) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (
      url.startsWith(appUrl) ||
      url.startsWith('blob:') ||
      url.startsWith('data:')
    ) {
      return;
    }
    event.preventDefault();
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url).catch(() => {});
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(appUrl);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('tn.zitouni.stockpda');
    const appUrl = await startLocalServer();
    createWindow(appUrl);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow(appUrl);
      }
    });
  });

  app.on('window-all-closed', () => {
    stopLocalServers();
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    stopLocalServers();
  });
}
