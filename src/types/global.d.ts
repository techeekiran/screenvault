import { ScreenVaultAPI } from '../../electron/preload';

declare global {
  interface Window {
    screenvault: ScreenVaultAPI;
  }
}

export {};
