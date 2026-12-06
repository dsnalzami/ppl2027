export declare function resetMockDatabase(): void;
export declare class PrismaClient {
  user: any;
  ruang: any;
  reservasi: any;
  $queryRawUnsafe(sql: string, ...params: unknown[]): Promise<any[]>;
  $transaction<T>(callback: (tx: PrismaClient) => Promise<T>): Promise<T>;
  $disconnect(): Promise<void>;
}
