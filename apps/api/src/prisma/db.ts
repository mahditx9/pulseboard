import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";

import type { Contract } from "./contract.d.js";
import contractJson from "./contract.json" with {
  type: "json"
};

// Validate environment variables
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not defined!");
}

// Build Prisma Contract
export const contract = contractFromJson<Contract>(
  contractJson
);

// Create Prisma Client
export const db = postgres({
  contract,

  url: databaseUrl,

  poolOptions: {
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 10
  }
});