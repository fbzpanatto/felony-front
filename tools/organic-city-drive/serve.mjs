import { build } from 'esbuild';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const publicRoot = resolve(root, 'public');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
};

export async function serveDrive(port) {
  const result = await build({
    absWorkingDir: root, entryPoints: ['tools/organic-city-drive/browser.ts'],
    bundle: true, format: 'esm', platform: 'browser', target: 'es2022', write: false, metafile: true,
  });
  const bundle = result.outputFiles[0].contents;
  const html = await readFile(new URL('index.html', import.meta.url));
  const server = createServer(async (request, response) => {
    if (request.method !== 'GET') return response.writeHead(405).end();
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const send = (content, ext) => response.writeHead(200, {
        'Content-Type': types[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-store',
      }).end(content);
      if (path === '/') return send(html, '.html');
      if (path === '/drive.js') return send(bundle, '.js');
      if (path === '/favicon.ico') return response.writeHead(204).end();
      const file = resolve(publicRoot, `.${path}`);
      if (!/^\/(assets|draco|basis)\//.test(path) || !file.startsWith(publicRoot + sep)) return response.writeHead(404).end();
      return send(await readFile(file), extname(file));
    } catch (error) {
      return response.writeHead(error.code === 'ENOENT' || error instanceof URIError ? 404 : 500).end();
    }
  });
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', done);
  });
  return { server, url: `http://127.0.0.1:${server.address().port}/`, bundle, inputs: Object.keys(result.metafile.inputs).sort() };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.argv[2] ?? 4178);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Use a TCP port between 1 and 65535');
  const { url } = await serveDrive(port);
  console.log(`${url}?world=organic`);
}
