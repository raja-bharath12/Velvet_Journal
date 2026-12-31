const { spawn } = require('node:child_process');

const server = spawn(process.execPath, ['server/index.js'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: process.env.PORT || '3456' },
});

const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

const cleanup = () => {
  server.kill();
  vite.kill();
  process.exit(0);
};

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
server.on('exit', (code) => {
  if (code && code !== 0) {
    vite.kill();
    process.exit(code);
  }
});
