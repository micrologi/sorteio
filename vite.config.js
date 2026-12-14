import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootNamesPath = path.resolve(__dirname, 'nomes.txt');

/**
 * Plugin Vite para servir e recarregar o arquivo `nomes.txt` diretamente da raiz
 * do projeto sem cache, além de copiá-lo para `dist/` no build.
 */
function rootNamesPlugin() {
  const serveNames = (req, res, next) => {
    const cleanUrl = (req.url || '').split('?')[0];
    if (cleanUrl !== '/nomes.txt') {
      return next();
    }

    if (!fs.existsSync(rootNamesPath)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('');
      return;
    }

    const content = fs.readFileSync(rootNamesPath, 'utf-8');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.end(content);
  };

  return {
    name: 'root-nomes-txt',
    configureServer(server) {
      server.middlewares.use(serveNames);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveNames);
    },
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (fs.existsSync(rootNamesPath) && fs.existsSync(distDir)) {
        fs.copyFileSync(rootNamesPath, path.join(distDir, 'nomes.txt'));
      }
    },
  };
}

export default defineConfig({
  plugins: [rootNamesPlugin()],
  publicDir: false,
});

