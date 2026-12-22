const status = await fetch('http://localhost/health', { unix: '/run/skills/installer.sock' });
process.exit(status.ok ? 0 : 1);
export {};
