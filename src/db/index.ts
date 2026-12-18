import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { env } from "../core/env";
import * as schema from "./schema";

export const sqlClient = postgres(env.DATABASE_URL, {
  prepare: false,
  max: env.databasePoolMax,
  idle_timeout: 20,
  connect_timeout: 30,
  ssl: env.databaseSsl ? "require" : false,
});

export const db = drizzle(sqlClient, { schema });