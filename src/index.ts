import { env } from "./core/env";
import { createApp } from "./app";
import { sqlClient } from "./db";

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`[lppm-backend] listening on http://${env.HOST}:${env.PORT}`);
  console.log(`[lppm-backend] environment: ${env.NODE_ENV}`);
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
