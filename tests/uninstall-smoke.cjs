// Windows only. Compile just the product hook, without installing an app,
// changing registry entries, or accessing the signed-in user's real profile.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const [binary, nsis] = process.argv.slice(2);
assert(binary && nsis, 'Pass the unpacked app directory and makensis.exe');
const app = path.resolve(binary);
const hook = fs.readFileSync('electron/uninstall.nsh', 'utf8');
const root = path.resolve('test-results');
fs.mkdirSync(root, { recursive: true });
const cwd = fs.mkdtempSync(path.join(root, 'uninstall-'));
const appdata = path.join(cwd, 'Profile');
const packageName = require('../electron/package.json').name;
assert.equal(packageName, 'unweave-studio');
const profile = path.join(appdata, packageName);
const library = path.join(profile, 'Library');
fs.mkdirSync(library, { recursive: true });
const files = [path.join(library, 'sample.wav'), path.join(profile, 'Preferences')];
const original = path.join(appdata, 'original.wav');
for (const file of [...files, original]) fs.writeFileSync(file, 'test');
for (const [name, answers, flags, remove] of [
    ['Keep', ['IDNO', 'IDYES'], [], false],
    ['Decline confirmation', ['IDYES', 'IDNO'], [], false],
    ['Silent uninstall', ['IDYES', 'IDYES'], ['/S'], false],
    ['Upgrade', ['IDYES', 'IDYES'], ['--updated'], false],
    ['Confirm removal', ['IDYES', 'IDYES'], [], true],
]) {
    // Script the two native dialogs via their NSIS silent defaults and
    // provide a fixture for the electron-builder update flag.
    const macro = hook.replaceAll('$APPDATA', '$EXEDIR\\Profile')
        .replace(/ IDNO uw_keep/g, () => ' /SD ' + answers.shift() + ' IDNO uw_keep')
        .replace('after uninstalling."', 'after uninstalling." /SD IDOK');
    assert(!macro.includes('$APPDATA'));
    assert.equal(answers.length, 0);
    fs.writeFileSync(path.join(cwd, 'check.nsi'), [
        'Unicode true', 'RequestExecutionLevel user', 'SilentInstall silent', 'OutFile "check.exe"',
        '!include "LogicLib.nsh"', '!include "FileFunc.nsh"',
        '!define APP_PACKAGE_NAME "' + packageName + '"',
        '!define isUpdated \'$R7 == "yes"\'',
        macro,
        'Section', 'StrCpy $INSTDIR "' + app + '"',
        'StrCpy $R7 "no"', '${GetParameters} $R6',
        '${If} $R6 == "--updated"', 'StrCpy $R7 "yes"', '${EndIf}',
        '!insertmacro customUnInstall', 'SectionEnd',
    ].join('\r\n'));
    const options = { cwd, env: { ...process.env, APPDATA: appdata }, windowsHide: true, timeout: 30000 };
    execFileSync(path.resolve(nsis), ['/V2', 'check.nsi'], options);
    execFileSync(path.join(cwd, 'check.exe'), flags, options);
    assert.equal(fs.existsSync(profile), !remove, name);
    for (const file of files) assert.equal(fs.existsSync(file), !remove, name);
    assert(fs.existsSync(original), 'External file was touched');
    console.log('PASS', name);
}
