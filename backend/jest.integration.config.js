module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/integration/**/*.integration.test.ts"],
  setupFiles: ["<rootDir>/tests/integration/env.setup.js"],
  testTimeout: 20000,
};
