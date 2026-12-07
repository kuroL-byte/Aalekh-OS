const path = require('node:path');
const { app, BrowserWindow, dialog, Menu, shell } = require('electron');
const { verifyManifestSignature } = require('./verifyUpdate.cjs');
const { STUDIO_OS_URL: BAKED_STUDIO_URL } = require('./studioConfig.cjs');

const STUDIO_URL = (process.env.STUDIO_OS_URL || BAKED_STUDIO_URL).replace(/\/+$/, '');
const STUDIO_ORIGIN = new URL(STUDIO_URL).origin;
const IS_PROD_LOCKED = app.isPackaged || process.env.NODE_ENV === 'production';

const ALLOWED_OAUTH_HOSTS = new Set([
  'accounts.google.com',
  'oauth2.googleapis.com',
  'login.microsoftonline.com',
]);

// Reject Node/Chromium remote debugging flags in packaged builds
const FORBIDDEN_DEBUG_FLAGS = [
  '--remote-debugging-port',
  '--remote-debugging-pipe',
  '--inspect',
  '--inspect-brk',
];

if (
  IS_PROD_LOCKED &&
  process.argv.some((arg) => FORBIDDEN_DEBUG_FLAGS.some((flag) => arg.toLowerCase().startsWith(flag)))
) {
  app.quit();
}

const gotInstanceLock = app.requestSingleInstanceLock();
if (!gotInstanceLock) {
  app.quit();
}

let mainWindow = null;

function isAllowedInAppUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin === STUDIO_ORIGIN) return true;
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co')) return true;
    if (parsed.protocol === 'https:' && ALLOWED_OAUTH_HOSTS.has(parsed.hostname)) return true;
    return false;
  } catch {
    return false;
  }
}

function isSafeExternalHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function compareSemver(a, b) {
  const pa = String(a).split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

async function checkSignedReleaseUpdate() {
  try {
    const res = await fetch(`${STUDIO_URL}/api/desktop/manifest?platform=${encodeURIComponent(process.platform)}`);
    if (!res.ok) return;
    const data = await res.json();
    const latest = data?.latest;
    if (!latest) return;

    // Strictly verify Ed25519 signature against embedded public key before trusting download URL
    if (!verifyManifestSignature(latest)) {
      console.warn('[desktop] Rejected unsigned or invalid release manifest signature.');
      return;
    }

    const currentVersion = app.getVersion();
    if (compareSemver(latest.version, currentVersion) > 0 && isSafeExternalHttpsUrl(latest.url)) {
      const choice = await dialog.showMessageBox({
        type: 'info',
        title: 'Studio OS Update Available',
        message: `A signed update (v${latest.version}) is available.`,
        detail: `Current version: v${currentVersion}. Verified with studio Ed25519 release key.`,
        buttons: ['Download Update', 'Later'],
        defaultId: 0,
      });
      if (choice.response === 0) {
        await shell.openExternal(latest.url);
      }
    }
  } catch {
    // Non-blocking background update check
  }
}

function createMainWindow() {
  if (IS_PROD_LOCKED) {
    Menu.setApplicationMenu(null);
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Archemist Studio OS',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !IS_PROD_LOCKED,
    },
  });

  if (IS_PROD_LOCKED) {
    mainWindow.webContents.on('devtools-opened', () => {
      mainWindow?.webContents.closeDevTools();
    });
    mainWindow.webContents.on('context-menu', (e) => {
      e.preventDefault();
    });
    mainWindow.webContents.on('before-input-event', (event, input) => {
      const key = input.key.toLowerCase();
      const isDevToolsCombo =
        key === 'f12' ||
        ((input.control || input.meta) && input.shift && ['i', 'j', 'c'].includes(key)) ||
        ((input.control || input.meta) && key === 'u');
      if (isDevToolsCombo) {
        event.preventDefault();
      }
    });
  }

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedInAppUrl(targetUrl)) {
      event.preventDefault();
      if (isSafeExternalHttpsUrl(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedInAppUrl(url)) {
      return { action: 'allow' };
    }
    if (isSafeExternalHttpsUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  void mainWindow.loadURL(STUDIO_URL);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  createMainWindow();
  void checkSignedReleaseUpdate();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
