import { createApp } from "./app";
import { sqlClient } from "./db";
import { config } from 'dotenv';
config({ path: '.env' }); // or .env.local

const app = createApp();

const server = app.listen(Number(process.env.PORT || 8000), process.env.HOST || "127.0.0.1", () => {
  console.log(`[lppm-backend] listening on http://localhost:${process.env.PORT}`);
  console.log(`[lppm-backend] environment: ${process.env.NODE_ENV}`);
});

async function shutdown(signal: string) {
  console.log(`[lppm-backend] received ${signal}, shutting down...`);

  server.close(async () => {
    try {
      await sqlClient.end();
      process.exit(0);
    } catch (error) {
      console.error("[lppm-backend] failed to close database connection", error);
      process.exit(1);
    }
  });

  // Force exit if connections do not close in time.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
