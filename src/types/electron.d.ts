interface Window {
  db?: {
    getTransactions: (fiscal_year: number) => Promise<unknown[]>;
    getYears: () => Promise<number[]>;
    saveTransaction: (transaction: unknown, entries: unknown[]) => Promise<unknown>;
    deleteTransaction: (id: string) => Promise<unknown>;
    getSetting: (key: string) => Promise<string | null>;
    setSetting: (key: string, value: string) => Promise<unknown>;
    getAssets: () => Promise<unknown[]>;
    saveAsset: (asset: unknown) => Promise<unknown>;
    deleteAsset: (id: string) => Promise<unknown>;
    exportBackup: () => Promise<string | null>;
    importBackup: () => Promise<{ transactions: number } | null>;
  };
  files?: {
    saveText: (defaultName: string, content: string) => Promise<string | null>;
    printToPdf: (defaultName: string) => Promise<string | null>;
  };
}
