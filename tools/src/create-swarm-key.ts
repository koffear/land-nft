import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './repo-paths.js';

// Kubo private network key (PSK v1). Generated locally, never committed.
const keyPath = join(repoRoot, 'infra', 'kubo', 'swarm.key');
const SWARM_KEY_BYTES = 32;

if (existsSync(keyPath)) {
  console.log(`Giữ nguyên swarm key đã có: ${keyPath}`);
} else {
  const key = randomBytes(SWARM_KEY_BYTES).toString('hex');
  writeFileSync(keyPath, `/key/swarm/psk/1.0.0/\n/base16/\n${key}\n`, { mode: 0o600, flag: 'wx' });
  console.log(`Đã tạo swarm key: ${keyPath}`);
}
