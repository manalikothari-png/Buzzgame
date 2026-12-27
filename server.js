// Run: node server.js   (keep india-buzzer-quiz.html in the same folder)
const http = require('http'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const KEY = process.env.HOST_KEY || crypto.randomBytes(4).toString('hex'); // only the host has this
const docs = {};

// Runs in the browser: gives the page the same calls it used inside Claude
function shim() {
  const key = new URLSearchParams(location.search).get('key') || '';
  let id;
  try { id = sessionStorage.id; } catch (e) {}
  id = id || Math.random().toString(36).slice(2, 10);
  try { sessionStorage.id = id; } catch (e) {}
  const write = (path, data) => fetch('/set?key=' + key, { method: 'POST', body: JSON.stringify({ path, data }) })
    .then(r => { if (!r.ok) throw new Error('refused'); });
  const watch = (read, cb) => {
    let last;
    const tick = async () => {
      try {
        const all = await (await fetch('/state')).json();
        const value = read(all), text = JSON.stringify(value);
        if (text !== last) { last = text; cb(value); }
      } catch (e) {}
      setTimeout(tick, 400);
    };
    tick();
  };
  const db = {
    doc: p => ({
      get: async () => { const v = (await (await fetch('/state')).json())[p]; return { exists: !!v, data: () => v }; },
      set: d => write(p, d),
      delete: () => write(p, null),
      onSnapshot: cb => watch(a => a[p] || null, v => cb({ exists: !!v, data: () => v }))
    }),
    collection: c => ({
      onSnapshot: cb => watch(a => Object.entries(a).filter(([k]) => k.startsWith(c + '/')),
        rows => cb({ docs: rows.map(([k, v]) => ({ id: k.split('/')[1], data: () => v })) }))
    })
  };
  const user = { id: async () => id, isOwner: async () => !!key };
  window.claude = { use: async name => (name === 'db' ? db : user) };
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/state') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(docs));
  }
  if (url.pathname === '/set' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 20000) req.destroy(); });
    req.on('end', () => {
      try {
        const { path, data } = JSON.parse(body);
        const isHost = url.searchParams.get('key') === KEY;
        if (!isHost && !(/^players\/[a-z0-9]+$/.test(path) && data)) { res.writeHead(403); return res.end(); }
        if (data) docs[path] = data; else delete docs[path];
        res.end('ok');
      } catch (e) { res.writeHead(400); res.end(); }
    });
    return;
  }
  const page = fs.readFileSync(__dirname + '/india-buzzer-quiz.html', 'utf8');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page.replace('<head>', () => '<head><script>(' + shim + ')()</script>'));
}).listen(PORT, () => {
  console.log('Host (open on your screen): http://localhost:' + PORT + '/?key=' + KEY);
  Object.values(os.networkInterfaces()).flat()
    .filter(n => n.family === 'IPv4' && !n.internal)
    .forEach(n => console.log('Friends on the same Wi-Fi: http://' + n.address + ':' + PORT));
});
