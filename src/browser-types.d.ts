import 'react';

declare module 'react' {
  interface CSSProperties {
    [customProperty: `--${string}`]: string | number | undefined;
  }
}

// Set by vite.config.js from the commit being built.
declare global {
  const __APP_COMMIT__: string;
}
