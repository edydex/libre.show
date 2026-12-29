'use strict';
// Switching services in the real app, on pretend TVs. See fixtures/service-switch-electron-app.js.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// realpath: on Windows the temporary folder can be a short name, which the isolated profile refuses.
const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ls-switch-')));
const profile = path.join(directory, 'profile');
const result = path.join(directory, 'result');
const services = path.join(__dirname, 'fixtures', 'switch-services');
fs.cpSync(services, path.join(profile, 'libre-show'), { recursive: true });
// The app only takes a filled profile that carries the mark of a test one.
fs.writeFileSync(path.join(profile, '.syncshow-isolated-test-user-data'), 'SyncShow isolated test user data v1\n', { mode: 0o600 });
const { documents } = JSON.parse(fs.readFileSync(path.join(services, 'local', 'services', 'index.json'), 'utf8'));
const idOf = title => Object.values(documents).find(item => item.title === title).syncId;
const env = { ...process.env, SYNCSHOW_TEST_USER_DATA_DIR: profile, SYNCSHOW_TEST_LAYOUT: 'libre-show', SWITCH_RESULT: result, SWITCH_SERVICES: `${idOf('Morning')},${idOf('Evening')}` };
delete env.ELECTRON_RUN_AS_NODE;
const run = spawnSync(require('electron'), [path.join(__dirname, 'fixtures', 'service-switch-electron-app.js'), '--syncshow-test-user-data', '--headless'], { env, encoding: 'utf8', timeout: 180_000 });
if (run.status === 0 && fs.existsSync(result)) {
  console.log(run.stdout.split('\n').filter(line => line.startsWith('PASS')).join('\n'));
  fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} else {
  console.error(run.stdout, run.stderr, run.error || '');
  console.error(`The switch rehearsal failed (${run.status ?? run.signal}). Its profile: ${directory}`);
  process.exitCode = 1;
}
