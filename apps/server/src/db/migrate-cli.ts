import { loadConfig } from '../config.js';
import { openDb } from './client.js';

const { dataDir } = loadConfig();
openDb(dataDir).sqlite.close();
console.log(`Migrasi selesai: ${dataDir}`);
