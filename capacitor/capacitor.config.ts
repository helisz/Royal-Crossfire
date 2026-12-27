import type { CapacitorConfig } from '@capacitor/cli';

// Royal Crossfire is shipped as a thin shell around its public GitHub Pages build.
// Game source: https://github.com/helisz/Royal-Crossfire
// Live build:  https://helisz.github.io/Royal-Crossfire/
//
// This URL is intentionally fixed. The app is an online shell around the live
// game, not a bundled or offline copy, so a Pages deployment goes live without
// shipping a new APK. Keep the trailing slash: the Vite build uses relative URLs.
const SITE_URL = 'https://helisz.github.io/Royal-Crossfire/';

const config: CapacitorConfig = {
  appId: 'io.github.helisz.royalcrossfire',
  appName: 'Royal Crossfire',
  webDir: 'www',
  backgroundColor: '#2b241e',
  loggingBehavior: 'none',
  android: {
    backgroundColor: '#2b241e',
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  server: {
    url: SITE_URL,
    errorPath: 'error.html',
  },
  plugins: {
    // The activity also enforces immersive mode itself; these values cover the
    // initial window and pass safe-area insets through to the edge-to-edge game.
    SystemBars: {
      hidden: true,
      style: 'DARK',
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
