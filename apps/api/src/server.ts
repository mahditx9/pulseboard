import "dotenv/config";

import type { Server } from "node:http";

import { app } from "./app.js";
import { db } from "./prisma/db.js";

const PORT = Number(process.env.PORT ?? 4000);

let httpServer: Server | undefined;
let isShuttingDown = false;

// Close database connection
async function closeDatabase(): Promise<void> {
  try {
    await db.close();

    console.log("PostgreSQL disconnected");
  } catch (error) {
    console.error("Database shutdown failed:", error);

    process.exitCode = 1;
  }
}

// Graceful shutdown
async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(`Received ${signal}. Shutting down...`);

  if (httpServer) {
    const server = httpServer;

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });

      console.log("HTTP server closed");
    } catch (error) {
      console.error("HTTP server shutdown failed:", error);

      process.exitCode = 1;
    }
  }

  await closeDatabase();
}

// Start server
async function startServer(): Promise<void> {
  try {
    await db.connect();

    console.log("PostgreSQL Connected Successfully");

    httpServer = app.listen(PORT, () => {
      console.log(
        `PulseBoard API running on http://localhost:${PORT}`
      );
    });

    httpServer.on("error", (error) => {
      console.error("HTTP server error:", error);

      process.exitCode = 1;

      void shutdown("SERVER_ERROR");
    });
  } catch (error) {
    console.error("Application startup failed:", error);

    process.exitCode = 1;

    await closeDatabase();
  }
}

// Handle termination signals
process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

void startServer();