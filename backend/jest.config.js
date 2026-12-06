module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  moduleNameMapper: {
    "^\.\./generated/prisma/client$": "<rootDir>/tests/mocks/prismaMock.js",
    "^@prisma/adapter-mariadb$": "<rootDir>/tests/mocks/prismaAdapterMock.js",
  },
  testMatch: ["**/tests/**/*.test.ts"],
  testPathIgnorePatterns: ["<rootDir>/tests/integration/"],
  clearMocks: true,
};
