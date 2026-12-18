// node services/catalog-publisher/bin/tmdb-coverage.mjs [<tmdb.json>]
// Prints the B2 coverage report (counts only) for a publication file. No network.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { coverageReport } from '../src/rows.mjs';
const file = process.argv[2] ?? path.join(os.homedir(), '.lori', 'catalog-out', 'tmdb', 'tmdb.json');
console.log(JSON.stringify(coverageReport(JSON.parse(await fs.readFile(file, 'utf8'))), null, 1));
