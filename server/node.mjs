// Runs the Footpath API server on Node 22+:  node --env-file=server/.dev.vars server/node.mjs
import http from 'node:http';
import {handle} from './worker.js';
const port = +process.env.PORT || 8787;
http.createServer(async (req, res) => {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 10000) { res.writeHead(413).end(); return; } chunks.push(c); }
  try {
    const r = await handle(new Request(`http://localhost:${port}${req.url}`, {method: req.method, headers: req.headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined}), process.env);
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
  } catch { res.writeHead(400).end(); }
}).listen(port, () => console.log(`Footpath API server on http://localhost:${port}`));
