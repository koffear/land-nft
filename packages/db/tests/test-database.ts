import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, inject } from 'vitest';
import { createDatabase } from '../src/connection.js';
import { TEMPLATE_DATABASE } from './global-setup.js';

export async function createTestDatabase() {
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const clusterUrl = inject('clusterUrl');
  const admin = new pg.Client(clusterUrl);
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE_DATABASE}`);
  } finally {
    await admin.end();
  }
  const url = clusterUrl.replace(/\/postgres$/, `/${name}`);
  return { db: createDatabase(url), url };
}

/** The database itself must refuse the write, naming the constraint (or the trigger rule). */
export async function expectViolation(write: Promise<unknown>, constraint: string): Promise<void> {
  await expect(write).rejects.toMatchObject({ constraint });
}
