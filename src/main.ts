import { main } from './cli.js';
main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Operation failed');
  process.exitCode = 1;
});
