const { app, BrowserWindow, ipcMain, nativeTheme, shell, dialog } = require('electron');
const path = require('path');
const config = require('./config');
const sidecar = require('./sidecar');
const { registerProtocol, registerScheme } = require('./protocol');
const setup = require('./first-run-setup');
const { guardQueueClose } = require('./queue-close');

// Keep the installed app's Chromium cache and preferences independent of development.
// Tests can still supply their own isolated profile.
if (config.isDev && !app.commandLine.hasSwitch('user-data-dir')) {
    app.setPath('userData', path.join(app.getPath('appData'), 'unweave-studio-dev'));
}

// Register privileged schemes BEFORE app is ready
registerScheme();

// ── IPC Handlers ──────────────────────────────────────────────
ipcMain.handle('get-app-version', () => app.getVersion());
ipcMain.handle('get-app-path', () => app.getAppPath());

let mainWindow;
ipcMain.on('engine-state', event => {
    event.returnValue = {
        required: setup.needsSetup(),
        address: config.isDev ? null : sidecar.address(),
        desktopToken: config.isDev ? process.env.UNWEAVE_DESKTOP_TOKEN : config.session,
    };
});
ipcMain.handle('setup-plan', () => setup.getPlan());
ipcMain.handle('start-gpu-setup', (event, device) =>
    setup.runSetup(device, update => {
        if (!event.sender.isDestroyed()) event.sender.send('gpu-setup-progress', update);
    }));
ipcMain.on('cancel-setup', () => setup.cancel());

// The renderer owns the header. Electron keeps the native hit targets for
// resizing, the system menu, and Windows Snap Layouts.
const integratedTitleBar = process.platform === 'win32' || process.platform === 'linux';

// Match --base and --top in studio.css, including the area Windows paints
// over the right side of the header.
function windowColors(dark) {
    return {
        backgroundColor: dark ? '#15161b' : '#fcfcfe',
        titleBarOverlay: {
            height: 42,
            color: dark ? '#1b1c23' : '#ffffff',
            symbolColor: dark ? '#cfcedc' : '#605f72',
        },
    };
}

ipcMain.on('set-window-theme', (event, dark) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || typeof dark !== 'boolean') return;
    const colors = windowColors(dark);
    mainWindow.setBackgroundColor(colors.backgroundColor);
    if (integratedTitleBar) mainWindow.setTitleBarOverlay(colors.titleBarOverlay);
});

function createWindow() {
    const colors = windowColors(nativeTheme.shouldUseDarkColors);
    mainWindow = new BrowserWindow({
        width: config.window.width,
        height: config.window.height,
        minWidth: config.window.minWidth,
        minHeight: config.window.minHeight,
        title: 'Unweave',
        icon: path.join(__dirname, 'assets', 'icon.png'),
        ...(integratedTitleBar && {
            titleBarStyle: 'hidden',
            titleBarOverlay: colors.titleBarOverlay,
        }),
        backgroundColor: colors.backgroundColor,
        show: false, // Don't show until ready
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            additionalArguments: [
                ...(integratedTitleBar ? ['--integrated-title-bar'] : []),
            ],
        },
    });

    if (integratedTitleBar) mainWindow.setMenu(null);
    guardQueueClose(mainWindow, () => app.quit());

    mainWindow.webContents.on('will-navigate', event => event.preventDefault());
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (url === 'https://github.com/sponsors/teowch' ||
            url === 'https://github.com/yt-dlp/yt-dlp/wiki/Extractors#exporting-youtube-cookies') {
            void shell.openExternal(url);
        }
        return { action: 'deny' };
    });

    // Show when ready to avoid white flash
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    // Load the frontend
    if (config.isDev) {
        mainWindow.loadURL(config.FRONTEND_DEV_URL);
        if (process.env.UNWEAVE_DEVTOOLS === '1') {
            mainWindow.webContents.openDevTools({ mode: 'detach' });
        }
    } else {
        mainWindow.loadFile(path.join(config.paths.frontendDist, 'index.html'));
    }

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// ── App Lifecycle ─────────────────────────────────────────────

if (!config.isDev && !app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow?.isMinimized()) mainWindow.restore();
        mainWindow?.focus();
    });
    app.whenReady().then(async () => {
        registerProtocol();
        await setup.initialize(() => mainWindow?.webContents.reload());
        createWindow();
        app.on('activate', () => {
            if (!mainWindow) createWindow();
        });
    }).catch(err => {
        dialog.showErrorBox('Unable to open Unweave', err.message);
        app.quit();
    });
}

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

// A window can still veto before-quit while separations are in progress.
app.on('will-quit', () => {
    setup.cancel();
    void sidecar.shutdown();
});
