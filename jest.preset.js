const nxPreset = require('@nx/jest/preset').default;

module.exports = {
  ...nxPreset,
  // Let Node execute CommonJS bridges directly. ts-jest only needs the typed sources.
  transform: {
    '^.+\\.[cm]?tsx?$': [
      'ts-jest',
      { tsconfig: '<rootDir>/tsconfig.spec.json' },
    ],
  },
};
