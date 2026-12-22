/** PostgreSQL SQLSTATE codes the services turn into domain errors instead of a 500. */
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';

/** What node-postgres puts on a database error; `constraint` names the rule that was broken. */
interface DatabaseError {
  code: string;
  constraint?: string;
}

const hasCode = (error: unknown, code: string): error is DatabaseError =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

export const isUniqueViolation = (error: unknown) => hasCode(error, UNIQUE_VIOLATION);
export const isForeignKeyViolation = (error: unknown) => hasCode(error, FOREIGN_KEY_VIOLATION);
