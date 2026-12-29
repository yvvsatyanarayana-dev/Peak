export interface SQLiteDbLike {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

const DB_NAME = 'peak_offline.db';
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
        PRAGMA cache_size = -8000;
        PRAGMA mmap_size = 67108864;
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
      CREATE INDEX IF NOT EXISTS idx_sessions_start_time ON sessions(start_time DESC);
      CREATE TABLE IF NOT EXISTS block_events (
        id TEXT PRIMARY KEY NOT NULL,
        timestamp INTEGER NOT NULL,
        unlocked INTEGER NOT NULL,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_block_events_ts ON block_events(timestamp DESC);
      CREATE TABLE IF NOT EXISTS streak (
        id INTEGER PRIMARY KEY NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS holographic_sessions (
        id TEXT PRIMARY KEY NOT NULL,
        date TEXT NOT NULL,
        flow_score INTEGER NOT NULL,
        trigger_type TEXT NOT NULL,
        compressed_blob TEXT NOT NULL,
        metadata_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_holo_date ON holographic_sessions(date);
      CREATE INDEX IF NOT EXISTS idx_holo_flow ON holographic_sessions(flow_score);
      CREATE TABLE IF NOT EXISTS arena_events (
        id TEXT PRIMARY KEY NOT NULL,
        timestamp INTEGER NOT NULL,
        difficulty INTEGER NOT NULL,
        target_app TEXT NOT NULL,
        trigger_type TEXT NOT NULL,
        outcome TEXT NOT NULL,
        reward REAL NOT NULL,
        reaction_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_arena_ts ON arena_events(timestamp);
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
