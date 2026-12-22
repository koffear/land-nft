import type { DB } from '@land/db';
import type { Kysely } from 'kysely';

/** Injection tokens for values that are not classes. Constructors use @Inject: tsx emits no type metadata. */
export const ENV = Symbol('ENV');
export const DATABASE = Symbol('DATABASE');

export type Database = Kysely<DB>;
