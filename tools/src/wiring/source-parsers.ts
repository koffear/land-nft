/** Member names of `enum <name> { ... }` in a Solidity source, in declaration order. */
export function parseSolidityEnum(source: string, name: string): string[] {
  const body = new RegExp(`enum\\s+${name}\\s*\\{([^}]*)\\}`).exec(source)?.[1];
  if (body === undefined) throw new Error(`không tìm thấy enum ${name}`);
  return body
    .split(',')
    .map((member) => member.trim())
    .filter((member) => member !== '');
}

/** `uint32 public constant NAME = 1 << n;` flags as name → bit value. */
export function parseSolidityFlags(source: string): Map<string, number> {
  const flags = new Map<string, number>();
  for (const match of source.matchAll(/uint32 public constant ([A-Z_]+) = 1 << (\d+);/g)) {
    const [, name, shift] = match;
    if (name !== undefined && shift !== undefined) flags.set(name, 1 << Number(shift));
  }
  return flags;
}

/** `bytes32 public constant X_ROLE = keccak256("Y");` as X_ROLE → Y. */
export function parseSolidityRoles(source: string): Map<string, string> {
  const roles = new Map<string, string>();
  for (const match of source.matchAll(
    /bytes32 public constant ([A-Z_]+_ROLE) = keccak256\("([^"]*)"\);/g,
  )) {
    const [, name, preimage] = match;
    if (name !== undefined && preimage !== undefined) roles.set(name, preimage);
  }
  return roles;
}

/** Names of `error Name(...);` declarations in a Solidity source. */
export function parseSolidityErrors(source: string): string[] {
  return [...source.matchAll(/^\s*error\s+([A-Z]\w*)\s*\(/gm)].map((match) => match[1] ?? '');
}

/** Values of `CREATE TYPE <name> AS ENUM (...)` plus later `ALTER TYPE <name> ADD VALUE`. */
export function parseSqlEnum(sql: string, name: string): string[] {
  const body = new RegExp(`CREATE TYPE ${name} AS ENUM \\(([^)]*)\\)`).exec(sql)?.[1];
  if (body === undefined) throw new Error(`không tìm thấy kiểu ${name} trong migration`);
  const values = [...body.matchAll(/'([^']+)'/g)].map((match) => match[1] ?? '');
  for (const added of sql.matchAll(new RegExp(`ALTER TYPE ${name} ADD VALUE '([^']+)'`, 'g'))) {
    values.push(added[1] ?? '');
  }
  return values;
}
