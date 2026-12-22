// Allowed directions (prompt section 5):
// domain -> none; chain -> domain; db -> domain; api/indexer -> domain, chain, db;
// mock-gateway -> domain, chain; web -> domain, chain. Apps never import each other.
module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    { name: 'no-unresolvable', severity: 'error', from: {}, to: { couldNotResolve: true } },
    {
      name: 'domain-has-no-internal-deps',
      severity: 'error',
      from: { path: '^packages/domain/' },
      to: { path: '^(packages/(chain|db)|apps|contracts|tools)/' },
    },
    {
      name: 'chain-depends-only-on-domain',
      severity: 'error',
      from: { path: '^packages/chain/' },
      to: { path: '^(packages/db|apps|tools)/' },
    },
    {
      name: 'db-depends-only-on-domain',
      severity: 'error',
      from: { path: '^packages/db/' },
      to: { path: '^(packages/chain|apps|tools)/' },
    },
    {
      name: 'no-db-in-web-or-gateway',
      severity: 'error',
      from: { path: '^apps/(web|mock-gateway)/' },
      to: { path: '^packages/db/' },
    },
    {
      name: 'apps-do-not-import-each-other',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(node_modules|dist|coverage|artifacts|cache)/' },
    includeOnly: '^(contracts|packages|apps|tools|e2e)/',
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
