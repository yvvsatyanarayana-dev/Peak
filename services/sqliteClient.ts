export interface SQLiteDbLike {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

const DB_NAME = 'focuslock_offline.db';
let sqliteDb: SQLiteDbLike | null = null;
let sqliteInitPromise: Promise<SQLiteDbLike | null> | null = null;

export async function getNativeSqliteDb(): Promise<SQLiteDbLike | null> {
  if (sqliteDb) return sqliteDb;
  if (sqliteInitPromise) return sqliteInitPromise;
  sqliteInitPromise = (async () => {
    try {
      const SQLite = await import('expo-sqlite');
      const db = (await SQLite.openDatabaseAsync(DB_NAME)) as SQLiteDbLike;
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA temp_store = MEMORY;
        CREATE TABLE IF NOT EXISTS kv_store (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS blocked_items (
        id TEXT PRIMARY KEY NOT NULL,
        type TEXT NOT NULL,
        identifier TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        mode TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY NOT NULL,
        profile_id TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY NOT NULL,
        done INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY NOT NULL,
        start_time INTEGER NOT NULL,
        completed INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS block_events (
        id TEXT PRIMARY KEY NOT NULL,
        timestamp INTEGER NOT NULL,
        unlocked INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS streak (
        id INTEGER PRIMARY KEY NOT NULL,
        data TEXT NOT NULL
      );
    `);
      sqliteDb = db;
      return db;
    } catch {
      sqliteInitPromise = null;
      return null;
    }
  })();
  return sqliteInitPromise;
}
