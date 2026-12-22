import { describe, expect, it } from 'vitest';
import { checkTables } from '../src/wiring/table-usage.js';

describe('W06 bảng được dùng', () => {
  it('counts a table named directly, with an alias or in a column, and reports the rest', () => {
    const sql = 'CREATE TABLE deals (\n);\nCREATE TABLE parcels (\n);\nCREATE TABLE ghosts (\n);';
    const code = "db.selectFrom('deals as d').innerJoin('parcels', 'parcels.id', 'd.parcel_id')";
    expect(checkTables(sql, code)).toEqual([expect.stringContaining('ghosts')]);
  });

  it('does not count a table whose name is only a prefix of another', () => {
    expect(checkTables('CREATE TABLE deal (\n);', "selectFrom('deals')")).toHaveLength(1);
  });

  it('does not count a string that only happens to equal the table name', () => {
    expect(checkTables('CREATE TABLE roles (\n);', "{ kind: 'roles', roles }")).toHaveLength(1);
  });
});
