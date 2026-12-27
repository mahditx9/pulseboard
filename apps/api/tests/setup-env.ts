import { config } from "dotenv";
import { fileURLToPath } from "node:url";

const envPath = fileURLToPath(
  new URL("../.env.test", import.meta.url)
);

// Detect CI environment
const isCI = process.env.CI === "true";

// Load local test environment
const result = config({
  path: envPath,
  override: false,
});

// Local environment must have .env.test
// CI receives environment variables from GitHub Actions
if (result.error && !isCI) {
  throw new Error("Failed to load .env.test");
}

// Validate database URL
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("Test DATABASE_URL is missing");
}

const url = new URL(databaseUrl);

// Safety check: never allow tests to connect to production DB
if (
  process.env.NODE_ENV !== "test" ||
  url.pathname !== "/pulseboard_test" ||
  !["127.0.0.1", "localhost"].includes(url.hostname)
) {
  throw new Error(
    "Tests must use the local pulseboard_test database"
  );
}

console.log("Test environment initialized successfully");