module.exports = {
  displayName: 'google',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js', 'html'],
  coverageDirectory: '../../coverage/packages/google',
  testMatch: ['<rootDir>/**/*integration.spec.ts'],
};
