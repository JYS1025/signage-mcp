// The sandbox exposes only the methods registered by preload.cjs.
interface Window {
  atelier: {
    onMenu(listener: (key: string) => void): void;
  } & Record<string, (data?: unknown) => Promise<{ ok: boolean; data?: any; error?: string; action?: string }>>;
}
