module.exports = {
  displayName: 'azure',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/packages/azure',
  testMatch: ['<rootDir>/**/*integration.spec.ts'],
};
