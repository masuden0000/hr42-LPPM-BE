import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

config({ path: '.env' });

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './supabase/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // Migrations (DDL) are more reliable through the session pooler / direct
    // connection (port 5432) than through the transaction pooler (port 6543).
    url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL!,
  },
  schemaFilter: ["public"],
});