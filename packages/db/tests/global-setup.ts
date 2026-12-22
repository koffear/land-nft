import type { TestProject } from 'vitest/node';
import { startDevDatabase } from '../src/dev-database.js';
import { createDatabase } from '../src/connection.js';
import { migrateToLatest } from '../src/migrate.js';
import { seedReferenceData } from '../src/seed.js';

export const TEMPLATE_DATABASE = 'land_template';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Connection string of the cluster's maintenance database; tests swap the database name. */
    clusterUrl: string;
  }
}

/** One cluster per run; each test file copies the migrated, seeded template database. */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const cluster = await startDevDatabase();
  await cluster.create(TEMPLATE_DATABASE);
  await migrateToLatest(cluster.urlFor(TEMPLATE_DATABASE));
  const db = createDatabase(cluster.urlFor(TEMPLATE_DATABASE));
  await seedReferenceData(db);
  await db.destroy();
  project.provide('clusterUrl', cluster.urlFor('postgres'));
  return () => cluster.stop();
}
