import { generateDatabaseTypes } from '../src/codegen.js';

const mode = process.argv.includes('--verify') ? 'verify' : 'write';
const { ok, output } = await generateDatabaseTypes(mode);
console.log(output);
if (!ok) process.exitCode = 1;
