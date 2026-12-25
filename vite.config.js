import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {defineConfig} from 'vite';

export default defineConfig({
  base: './',
  // Shown in 設定 so a check can tell which commit is live.
  define: {__APP_COMMIT__: JSON.stringify((process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7))},
  plugins: [{
    name: 'tenbin-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const template = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8');
      const assets = Object.keys(bundle).filter(name => name.startsWith('assets/')).sort();
      const version = createHash('sha256').update(template).update(JSON.stringify(assets));
      for (const name of ['../index.html', 'manifest.webmanifest', 'manifest-dark.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) {
        version.update(readFileSync(new URL('./public/' + name, import.meta.url)));
      }
      const hash = version.digest('hex').slice(0, 16);
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: template.replace('__BUILD_ID__', hash).replace('/* PRECACHE */ []', JSON.stringify(assets.map(name => './' + name))),
      });
    },
  }],
});
