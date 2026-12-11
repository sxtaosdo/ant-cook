import { readAntMainDocument } from './antBundleConfig.ts';

if (process.argv.length !== 2) throw new Error('Export the current main catalog to stdout (no project writes).');
process.stdout.write(`${JSON.stringify(readAntMainDocument(), null, 2)}\n`);
