import { defineConfig } from 'astro/config';
import { SITE_URL } from './src/site/config';
import { ADS, adsActive } from './src/site/ads';

export default defineConfig({
  site: SITE_URL,
  // Optional subfolder hosting; ocarinahero.app and local development use '/'.
  base: process.env.BASE_PATH ?? '/',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // public/_headers caches /assets/* as immutable.
    assets: 'assets',
    // The CSP is script-src 'self': every script and stylesheet is a file.
    inlineStylesheets: 'never',
  },
  // Every song opens as its own page; links marked `data-astro-prefetch` fetch it as they are pressed (the Songbook also on hover).
  prefetch: { prefetchAll: false, defaultStrategy: 'tap' },
  compressHTML: false,
  vite: {
    build: { assetsInlineLimit: 0 },
    // Client code reads this constant, so with ads off the minifier drops every ad path from the bundles.
    define: { __ADS__: JSON.stringify(adsActive(ADS)) },
    // tailscale serve proxies with the tailnet hostname as Host header.
    server: { allowedHosts: ['.ts.net'] },
  },
  server: { host: true, port: 5173 },
});
