import 'reflect-metadata';
import { createApp } from './app.js';
import { readEnv } from './core/env.js';
import { log } from './core/log.js';

const env = readEnv(process.env);
const app = await createApp(env);
await app.listen(env.API_PORT, '127.0.0.1');
log('info', 'API đang chạy', { port: env.API_PORT, chainId: env.CHAIN_ID });
