import type { InStatement, ResultSet } from "@libsql/client";

type QueryResult = Pick<ResultSet, "rows" | "rowsAffected">;
export interface AppTransaction {
  execute(statement: InStatement): Promise<QueryResult>;
  commit(): Promise<void>;
  close(): void | Promise<void>;
}
export interface AppDatabase {
  execute(statement: InStatement): Promise<QueryResult>;
  batch(statements: InStatement[], mode: "read" | "write"): Promise<QueryResult[]>;
  transaction(mode: "write" | "read"): Promise<AppTransaction>;
}
export function createPostgresDatabase(connectionString: string): AppDatabase;
