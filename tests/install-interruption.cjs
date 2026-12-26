// Run the Windows file-install step in a scratch directory. Use the actual
// installer payload and electron-builder's NSIS macro, without touching any
// installed version, shortcuts, shell registrations or user profile.
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const [installer, nsis, plugins] = process.argv.slice(2);
assert(installer && nsis && plugins, 'Pass the installer, makensis.exe and x86-unicode plugin directory');
const reference = path.join(path.dirname(installer), 'win-unpacked');
const root = path.resolve('test-results');
fs.mkdirSync(root, { recursive: true });
const cwd = fs.mkdtempSync(path.join(root, 'interruption-'));
const target = path.join(cwd, 'app');
const exe = path.join(cwd, 'install-test.exe');
const options = { cwd, env: { ...process.env, TEMP: cwd, TMP: cwd }, windowsHide: true, timeout: 90000 };

function prepare() {
    // electron-builder embeds a 7z stream verbatim. The two unsigned 64-bit
    // fields in its start header give the final header offset and length.
    const bytes = fs.readFileSync(installer);
    const offset = bytes.indexOf(Buffer.from('377abcaf271c', 'hex'));
    assert(offset >= 0);
    const end = offset + 32 + Number(bytes.readBigUInt64LE(offset + 12) + bytes.readBigUInt64LE(offset + 20));
    assert(end <= bytes.length);
    fs.writeFileSync(path.join(cwd, 'app.7z'), bytes.subarray(offset, end));
    const include = path.resolve('electron/node_modules/app-builder-lib/templates/nsis/include/extractAppPackage.nsh');
    fs.writeFileSync(path.join(cwd, 'test.nsi'), [
        'Unicode true', 'RequestExecutionLevel user', 'SilentInstall silent', 'OutFile "install-test.exe"',
        '!include "LogicLib.nsh"', '!define PRODUCT_NAME "Unweave Studio"',
        '!addplugindir "' + path.resolve(plugins) + '"', '!include "' + include + '"',
        'LangString appCannotBeClosed 1033 "Copy failed"',
        'Section', 'InitPluginsDir', 'SetOutPath "$EXEDIR\\app"',
        '!insertmacro extractUsing7za "$EXEDIR\\app.7z"', 'SectionEnd',
    ].join('\r\n'));
    execFileSync(path.resolve(nsis), ['/V2', 'test.nsi'], options);
}

async function run() {
    prepare();
    const child = spawn(exe, [], options);
    const exited = once(child, 'exit');
    while (child.exitCode === null && child.signalCode === null) {
        if (fs.existsSync(target) && fs.readdirSync(target).length > 0) break;
        await delay(10);
    }
    assert(child.kill(), 'Expected to stop the installer while copying files');
    await exited;
    const list = folder => fs.readdirSync(folder, { recursive: true })
        .filter(file => fs.statSync(path.join(folder, file)).isFile());
    const before = list(target);
    const expected = list(reference);
    console.log('Interrupted with', before.length, 'of', expected.length, 'files');
    assert(before.length > 0 && before.length < expected.length);
    execFileSync(exe, [], options);
    for (const file of expected) {
        assert(fs.readFileSync(path.join(reference, file)).equals(fs.readFileSync(path.join(target, file))), file);
    }
    console.log('PASS retry restored all', expected.length, 'files byte for byte');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
