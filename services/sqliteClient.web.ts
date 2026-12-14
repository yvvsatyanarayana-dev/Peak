export interface SQLiteDbLike {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

// Web uses localStorage persistence directly in database.ts so Metro does not bundle wa-sqlite.wasm.
export async function getNativeSqliteDb(): Promise<SQLiteDbLike | null> {
  return null;
}
