import * as SQLite from "expo-sqlite";
import { SCHEMA_SQL } from "./schema";
import type { AppDatabase } from "./types";

const DATABASE_NAME = "tiptracker.db";
const SCHEMA_VERSION = 8;

const MIGRATION_V2 = `
ALTER TABLE profile ADD COLUMN appearance_json TEXT;
`;

const MIGRATION_V3 = `
ALTER TABLE profile ADD COLUMN weekly_goal_cents INTEGER;
ALTER TABLE profile ADD COLUMN show_tip_jar INTEGER NOT NULL DEFAULT 1;
ALTER TABLE profile ADD COLUMN tip_jar_celebrated_week TEXT;
`;

const MIGRATION_V4 = `
CREATE TABLE IF NOT EXISTS savings_goal (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target_cents INTEGER NOT NULL CHECK (target_cents > 0),
  target_date TEXT,
  horizon TEXT NOT NULL CHECK (horizon IN ('short', 'long')),
  weekly_set_aside_cents INTEGER NOT NULL CHECK (weekly_set_aside_cents >= 0),
  saved_cents INTEGER NOT NULL CHECK (saved_cents >= 0),
  status TEXT NOT NULL CHECK (status IN ('active', 'complete', 'archived')),
  celebrated INTEGER NOT NULL CHECK (celebrated IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS goal_entry (
  id TEXT PRIMARY KEY NOT NULL,
  goal_id TEXT NOT NULL REFERENCES savings_goal(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('set_aside', 'add', 'withdraw', 'adjust', 'skip')),
  amount_cents INTEGER NOT NULL,
  week_start TEXT,
  created_at TEXT NOT NULL
);
`;

const MIGRATION_V5 = `
ALTER TABLE profile ADD COLUMN pay_period_starts_on INTEGER NOT NULL DEFAULT 5;
ALTER TABLE profile ADD COLUMN pay_period_weeks INTEGER NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS pay_stub (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  pay_date TEXT,
  regular_minutes INTEGER NOT NULL,
  overtime_minutes INTEGER NOT NULL,
  hourly_rate_cents INTEGER NOT NULL,
  gross_wages_cents INTEGER NOT NULL,
  cash_tips_cents INTEGER NOT NULL,
  card_tips_cents INTEGER NOT NULL,
  gross_pay_cents INTEGER NOT NULL,
  other_deductions_cents INTEGER NOT NULL,
  net_pay_cents INTEGER NOT NULL,
  taxes_json TEXT NOT NULL,
  confidence_json TEXT NOT NULL,
  photo_data_url TEXT,
  created_at TEXT NOT NULL
);
`;

const MIGRATION_V8 = `
ALTER TABLE profile ADD COLUMN goal_indicator TEXT;
`;

const MIGRATION_V7 = `
ALTER TABLE role ADD COLUMN tip_out_customized INTEGER NOT NULL DEFAULT 0;
`;

const MIGRATION_V6 = `
CREATE TABLE IF NOT EXISTS budget_ledger (
  profile_id TEXT PRIMARY KEY NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  json TEXT NOT NULL
);
`;

let opening: Promise<AppDatabase> | null = null;

export function openDatabase(): Promise<AppDatabase> {
  if (!opening) {
    opening = openAndMigrate().catch((error) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}

async function openAndMigrate(): Promise<AppDatabase> {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
  await db.execAsync("PRAGMA foreign_keys = ON;");
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  const version = row?.user_version ?? 0;
  if (version === 0) {
    await db.execAsync(SCHEMA_SQL);
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  } else if (version < SCHEMA_VERSION) {
    if (version < 2) await db.execAsync(MIGRATION_V2);
    if (version < 3) await db.execAsync(MIGRATION_V3);
    if (version < 4) await db.execAsync(MIGRATION_V4);
    if (version < 5) await db.execAsync(MIGRATION_V5);
    if (version < 6) await db.execAsync(MIGRATION_V6);
    if (version < 7) await db.execAsync(MIGRATION_V7);
    if (version < 8) await db.execAsync(MIGRATION_V8);
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  } else if (version !== SCHEMA_VERSION) {
    throw new Error(`This Apron Pocket file is version ${version}. This app reads version ${SCHEMA_VERSION}.`);
  } else {
    await db.execAsync("PRAGMA foreign_keys = ON;");
  }
  return db;
}
