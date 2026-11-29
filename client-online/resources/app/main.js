














const { app, BrowserWindow, Menu, dialog } = require('electron');
const remote = require('./remote');
// Online mode: set remoteUrl in remote.json (or MSP2016_REMOTE_URL). Empty = old local-server behaviour.
const REMOTE_URL = remote.loadRemoteUrl(__dirname);







// Local mode talks to a self-signed server; online mode uses the host's real TLS certificate.
if (!REMOTE_URL) app.commandLine.appendSwitch('ignore-certificate-errors');







const path = require('path');


(() => {
  const fsx = require("fs");
  const psx = require("path");
  const streamx = require("stream");
  if (fsx.__msp2016LogSink) return;
  const APP_ROOT = psx.normalize(psx.join(__dirname, ".."));
  const RUNTIME_DIR = process.env.MSP2016_LOG_DIR || psx.normalize(psx.join(__dirname, "..", "..", "runtime", "logs"));
  const DEV_ONLY = /^(?:login-debug|gas-debug|behavior|mood|gw-trace|gateway-timing|comserv-trace)\.log$/i;
  const real = {
    appendFileSync: fsx.appendFileSync.bind(fsx),
    appendFile: fsx.appendFile.bind(fsx),
    createWriteStream: fsx.createWriteStream.bind(fsx),
    mkdirSync: fsx.mkdirSync.bind(fsx),
  };
  const discard = new streamx.Writable({ write(chunk, enc, cb) { cb(); } });
  const resolveSink = (target) => {
    const s = String(target);
    const name = psx.basename(s);
    if (DEV_ONLY.test(name)) return null;
    const abs = psx.isAbsolute(s) ? psx.normalize(s) : psx.resolve(APP_ROOT, s);
    if (!abs.toLowerCase().startsWith(APP_ROOT.toLowerCase() + psx.sep)) return s;
    const rel = abs.slice(APP_ROOT.length + 1).split(psx.sep).join("/");
    if (!/^logs\//i.test(rel) && !/\.log$/i.test(rel)) return s;
    return psx.join(RUNTIME_DIR, name);
  };
  const ready = (p) => {
    if (p === null) return null;
    if (/\.log$/i.test(p)) { try { real.mkdirSync(psx.dirname(p), { recursive: true }); } catch {} }
    return p;
  };
  fsx.appendFileSync = (target, ...rest) => {
    const p = ready(resolveSink(target));
    return p === null ? undefined : real.appendFileSync(p, ...rest);
  };
  fsx.appendFile = (target, ...rest) => {
    const p = ready(resolveSink(target));
    if (p === null) { const a = rest[rest.length - 1]; if (typeof a === "function") a(null); return undefined; }
    return real.appendFile(p, ...rest);
  };
  fsx.createWriteStream = (target, ...rest) => {
    const p = ready(resolveSink(target));
    return p === null ? discard : real.createWriteStream(p, ...rest);
  };
  fsx.__msp2016LogSink = 1;
})();
app.commandLine.appendSwitch(

  'ppapi-flash-path',

  path.join(__dirname, 'plugins', 'pepflashplayer32_32_0_0_371.dll')

);

app.commandLine.appendSwitch('ppapi-flash-version', '32.0.0.371');



const GAME_URL = process.env.MSP2016_URL || (REMOTE_URL ? `${REMOTE_URL}/flash.html` : 'http://localhost:1600/flash.html');



function createWindow() {

  Menu.setApplicationMenu(Menu.buildFromTemplate([

    {

      label: 'Game',

      submenu: [

        {

          label: 'Log Out (back to front page)',

          accelerator: 'Ctrl+L',

          click: (item, focusedWindow) => {

            if (focusedWindow) focusedWindow.loadURL(GAME_URL);

          },

        },

        {

          label: 'Reload',

          accelerator: 'Ctrl+R',

          click: (item, focusedWindow) => {

            if (focusedWindow) focusedWindow.reload();

          },

        },

      ],

    },

  ]));

  const win = new BrowserWindow({

    width: 1280,

    height: 800,

    autoHideMenuBar: true,

    backgroundColor: '#000000',

    title: 'MSP 2016',

    icon: path.join(__dirname, 'MSP2016.ico'),

    webPreferences: {

      nodeIntegration: false,

      contextIsolation: true,

      webSecurity: false,

      allowRunningInsecureContent: true,

      plugins: true,

    },

  });



  const fs = require('fs');

  const consoleLog = process.env.MSP2016_CONSOLE_LOG
    || path.join(app.getPath('logs'), 'client-console.log');

  win.webContents.on('console-message', (event, level, message) => {

    try {

      fs.appendFileSync(consoleLog, `[${new Date().toISOString()}] L${level} ${message}\n`);

    } catch {}

  });

  win.loadURL(GAME_URL);










  win.webContents.on('will-navigate', (event, url) => {

    try {

      const next = new URL(url);

      const entry = new URL(GAME_URL);

      if (next.origin === entry.origin && next.pathname === entry.pathname) return;

    } catch {}

    event.preventDefault();

    win.loadURL(GAME_URL);

  });









  const http = REMOTE_URL.startsWith('https:') ? require('https') : require('http');
  let pollSince = Date.now();

  const pollLogout = () => {

    let entry;

    try {

      entry = new URL(GAME_URL);

    } catch { return; }

    const req = http.get(entry.origin + '/api/logout-signal?since=' + pollSince, (res) => {

      let raw = '';

      res.on('data', (chunk) => { raw += chunk; });

      res.on('end', () => {

        try {

          const body = JSON.parse(raw);

          if (body && body.logout) {

            pollSince = Date.now();

            win.loadURL(GAME_URL);

          }

        } catch {}

      });

    });

    req.on('error', () => {});

    req.setTimeout(2500, () => { req.destroy(); });

  };

  setInterval(pollLogout, 3000);

  win.on('closed', () => {

    if (process.platform !== 'darwin') app.quit();

  });

  return win;

}



async function startOnline() {
  if (!REMOTE_URL) return createWindow(); // legacy local mode
  remote.startForwarder(REMOTE_URL, 1600); // the SWF's compiled-in local endpoint -> central server
  for (;;) {
    for (let i = 0; i < 4; i += 1) { // free hosting can need ~1 minute to wake up
      if (await remote.checkBackend(REMOTE_URL)) return createWindow();
      await new Promise((r) => setTimeout(r, 5000));
    }
    const { response } = await dialog.showMessageBox({
      type: 'error',
      title: 'MSP 2016 - brak polaczenia',
      message: 'Nie mozna polaczyc sie z serwerem gry.',
      detail: 'Serwer jest niedostepny albo baza danych nie odpowiada. Konta i postepy sa zapisywane tylko na serwerze, wiec gra nie uruchomi sie bez polaczenia. Sprawdz internet i sprobuj ponownie.',
      buttons: ['Sprobuj ponownie', 'Zamknij'], defaultId: 0, cancelId: 1,
    });
    if (response !== 0) return app.quit();
  }
}
app.whenReady().then(startOnline);

app.on('window-all-closed', () => {

  if (process.platform !== 'darwin') app.quit();

});

app.on('activate', () => {

  if (BrowserWindow.getAllWindows().length === 0) createWindow();

});

