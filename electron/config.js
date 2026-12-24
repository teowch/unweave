const { app } = require('electron');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const isDev = !app.isPackaged;
const project = path.join(__dirname, '..');
const data = isDev ? project : app.getPath('userData');
const resources = isDev ? project : process.resourcesPath;
const paths = {
    pythonExe: path.join(resources, 'python', process.platform === 'win32' ? 'python.exe' : 'bin/python3'),
    backendCwd: path.join(resources, 'backend'),
    frontendDist: path.join(resources, 'frontend-dist'),
    library: isDev && process.env.LIBRARY_PATH || path.join(data, 'Library'),
    models: path.join(data, 'models'),
    uploads: path.join(data, 'uploads'),
    engines: path.join(data, 'engines'),
};

module.exports = {
    isDev, paths,
    FRONTEND_DEV_URL: 'http://localhost:' + (process.env.FRONTEND_PORT || 5173),
    session: randomBytes(32).toString('hex'),
    window: { width: 1400, height: 900, minWidth: 900, minHeight: 600 },
};
