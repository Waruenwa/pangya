import { createApp } from './app.js';
import { readConfig } from './config/env.js';

async function main() {
  const config = readConfig();
  const backend = createApp(config);
  let shuttingDown = false;

  async function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    backend.app.log.info({ signal }, 'Backend shutting down');
    try {
      await backend.close();
    } catch (error) {
      backend.app.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Backend shutdown failed');
      process.exitCode = 1;
    }
  }

  process.once('SIGINT', () => { void shutdown('SIGINT'); });
  process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
  try {
    await backend.start();
  } catch (error) {
    await shutdown('startup-error');
    throw error;
  }
}

main().catch(error => {
  // Configuration errors are intentionally generic and never include environment values.
  const message = error instanceof Error && /^Invalid [A-Z_]+$/.test(error.message)
    ? error.message : 'Backend failed to start';
  console.error(JSON.stringify({ level: 'error', message }));
  process.exitCode = 1;
});
