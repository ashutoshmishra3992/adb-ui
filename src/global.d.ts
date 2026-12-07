import type { AdbApi } from '../shared/types';

declare global {
  interface Window {
    adbApi: AdbApi;
  }
}

export {};
