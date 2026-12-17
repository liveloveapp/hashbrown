module.exports = {
  ...require('./jest.config.ts'),
  displayName: 'dotnet-conformance-harness',
  testMatch: require('./test-suites.ts').dotnetTestSuites.harness.map(
    (file: string) => `<rootDir>/${file}`,
  ),
};
