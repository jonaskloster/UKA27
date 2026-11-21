import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * API for romplan-editoren. Kjører KUN i dev-serveren (`apply: 'serve'`), så
 * tegningene i tegninger/ blir aldri en del av det publiserte bygget.
 */
function editorApi(): Plugin {
  return {
    name: 'romplan-editor-api',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root;
      const dataDir = path.join(root, 'src/data');
      const pngDir = path.join(root, 'tegninger/png');

      // Hold [x, z]-par på én linje så JSON-filene er lette å lese i diff.
      const pretty = (v: unknown) =>
        JSON.stringify(v, null, 2).replace(/\[\s+(-?[\d.e-]+),\s+(-?[\d.e-]+)\s+\]/g, '[$1, $2]') + '\n';

      server.middlewares.use('/__editor', async (req, res) => {
        const send = (status: number, body: unknown, type = 'application/json') => {
          res.statusCode = status;
          res.setHeader('Content-Type', type);
          res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
        };
        try {
          const url = new URL(req.url ?? '/', 'http://x');

          if (req.method === 'GET' && url.pathname === '/data') {
            const [building, drawings] = await Promise.all([
              fs.readFile(path.join(dataDir, 'building.json'), 'utf8'),
              fs.readFile(path.join(dataDir, 'drawings.json'), 'utf8'),
            ]);
            return send(200, `{"building":${building},"drawings":${drawings}}`);
          }

          if (req.method === 'GET' && url.pathname.startsWith('/tegninger/')) {
            const name = decodeURIComponent(url.pathname.slice('/tegninger/'.length));
            if (!/^[\w .()-]+\.png$/.test(name)) return send(400, { error: 'Ugyldig filnavn' });
            const file = await fs.readFile(path.join(pngDir, name)).catch(() => null);
            if (!file) return send(404, { error: `Fant ikke tegninger/png/${name}` });
            res.setHeader('Cache-Control', 'no-cache');
            return send(200, file, 'image/png');
          }

          if (req.method === 'POST' && url.pathname === '/save') {
            let body = '';
            for await (const chunk of req) body += chunk;
            const { building, drawings } = JSON.parse(body);
            if (!Array.isArray(building?.floors) || !Array.isArray(drawings?.drawings)) {
              return send(400, { error: 'Uventet dataformat' });
            }
            await fs.writeFile(path.join(dataDir, 'building.json'), pretty(building));
            await fs.writeFile(path.join(dataDir, 'drawings.json'), pretty(drawings));
            return send(200, { ok: true });
          }

          send(404, { error: 'Ukjent endepunkt' });
        } catch (err) {
          send(500, { error: String(err) });
        }
      });
    },
  };
}

/**
 * Tilbakemeldinger i dev uten Supabase (ui/feedback.ts): lagres som JSON + JPG i tilbakemeldinger/.
 * Bare i dev-serveren; i bygget brukes Supabase.
 */
function feedbackApi(): Plugin {
  return {
    name: 'tilbakemelding-dev',
    apply: 'serve',
    configureServer(server) {
      const dir = path.join(server.config.root, 'tilbakemeldinger');
      server.middlewares.use('/__tilbakemelding', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          return res.end();
        }
        try {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const { bilde, ...row } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
          const base = `${stamp}-${row.type}-${String(row.id).slice(0, 8)}`;
          await fs.mkdir(dir, { recursive: true });
          if (typeof bilde === 'string' && bilde.startsWith('data:image/jpeg;base64,')) {
            await fs.writeFile(path.join(dir, `${base}.jpg`), Buffer.from(bilde.split(',')[1], 'base64'));
            row.bilde = `${base}.jpg`;
          }
          await fs.writeFile(path.join(dir, `${base}.json`), JSON.stringify(row, null, 2) + '\n');
          server.config.logger.info(`tilbakemelding lagret: tilbakemeldinger/${base}.json`);
          res.statusCode = 201;
          res.end('{}');
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(err) }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [editorApi(), feedbackApi()],
});
