interface Window {
  db: {
    getTransactions: (fiscal_year: number) => Promise<any[]>;
    saveTransaction: (transaction: any, entries: any[]) => Promise<any>;
    deleteTransaction: (id: string) => Promise<any>;
    getSetting: (key: string) => Promise<any>;
    setSetting: (key: string, value: string) => Promise<any>;
    getAssets: (fiscal_year: number) => Promise<any[]>;
    saveAsset: (asset: any) => Promise<any>;
  };
}
