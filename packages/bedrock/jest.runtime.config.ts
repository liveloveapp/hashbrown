module.exports = {
  displayName: 'bedrock-runtime-verification',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  moduleFileExtensions: ['ts', 'js'],
  testMatch: ['<rootDir>/**/*.runtime.ts'],
  maxWorkers: 1,
};
