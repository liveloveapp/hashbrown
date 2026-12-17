module.exports = {
  ...require('./jest.config.ts'),
  displayName: 'dotnet-conformance-runtime',
  testMatch: require('./test-suites.ts')
    .runtimeFiles(process.env['HASHBROWN_RUNTIME_PARTITION'])
    .map((file: string) => `<rootDir>/${file}`),
};
