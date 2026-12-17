module.exports = {
  displayName: 'typesafe',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/packages/typesafe',
  testMatch: ['<rootDir>/**/*integration.spec.ts'],
};
