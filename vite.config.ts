import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

function normalizeBasePath(raw?: string): string {
  if (!raw || raw.trim() === '' || raw.trim() === '/') {
    return '/';
  }
  const trimmed = raw.trim();
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function githubPagesSpaFallbackPlugin(basePath: string): Plugin {
  return {
    name: 'github-pages-spa-fallback',
    apply: 'build',
    generateBundle() {
      const escapedBase = JSON.stringify(basePath);
      this.emitFile({
        type: 'asset',
        fileName: '404.html',
        source: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Salah Clock</title>
    <script>
      (function () {
        var base = ${escapedBase};
        try {
          var fullPath = window.location.pathname + window.location.search + window.location.hash;
          if (fullPath.indexOf(base) === 0) {
            sessionStorage.setItem('salah-spa-redirect', fullPath);
          }
        } catch (e) {}
        window.location.replace(base);
      })();
    </script>
  </head>
  <body></body>
</html>
`,
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rawBasePath =
    env.VITE_BASE_PATH && env.VITE_BASE_PATH.trim().length > 0
      ? env.VITE_BASE_PATH
      : '/salah-timings/';
  const basePath = normalizeBasePath(rawBasePath);

  return {
    base: basePath,
    build: {
      chunkSizeWarningLimit: 700,
    },
    plugins: [
      react(),
      githubPagesSpaFallbackPlugin(basePath),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: [],
        manifest: {
          name: 'Salah Clock',
          short_name: 'Salah Clock',
          description:
            'A calm, privacy-conscious prayer companion with verified calculation methods, timezone-accurate countdowns, monthly schedules, and Qibla bearing.',
          theme_color: '#071312',
          background_color: '#071312',
          display: 'standalone',
          orientation: 'portrait-primary',
          categories: ['lifestyle', 'utilities'],
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
  };
});
