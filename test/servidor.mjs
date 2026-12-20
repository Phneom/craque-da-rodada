// Servidor de teste: site estático + /rest/v1 -> PostgREST local + /auth/v1 falso
import http from 'node:http'; import { readFileSync, existsSync } from 'node:fs'; import { execSync } from 'node:child_process'; import { randomUUID } from 'node:crypto';
import { jwt } from './jwt.mjs';
const RAIZ = new URL('..', import.meta.url).pathname;
const usuarios = {}; // email -> {id, senha, nome}
for (const [id, email, nome] of [['11111111-1111-1111-1111-111111111111', 'pedro@teste.com', 'Pedro'], ['22222222-2222-2222-2222-222222222222', 'ana@teste.com', 'Ana']]) usuarios[email] = { id, senha: '123456', nome };
const sessao = u => { const t = jwt({ role: 'authenticated', sub: u.id, email: u.email }); return { access_token: t, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: { nome: u.nome }, app_metadata: {}, created_at: new Date().toISOString() } }; };
const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(o)); };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' }); return res.end(); }
  let body = ''; for await (const c of req) body += c;
  if (url.pathname.startsWith('/auth/v1')) {
    const b = body ? JSON.parse(body) : {};
    if (url.pathname.endsWith('/token')) {
      if (url.searchParams.get('grant_type') === 'refresh_token') { const id = String(b.refresh_token).slice(2); const u = Object.values(usuarios).find(x => x.id === id); return u ? json(res, 200, sessao({ ...u, email: Object.keys(usuarios).find(k => usuarios[k] === u) })) : json(res, 400, { error: 'invalid_grant' }); }
      const u = usuarios[b.email]; if (!u || u.senha !== b.password) return json(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' });
      return json(res, 200, sessao({ ...u, email: b.email }));
    }
    if (url.pathname.endsWith('/signup')) {
      if (usuarios[b.email]) return json(res, 400, { msg: 'User already registered', error_code: 'user_already_exists' });
      const u = { id: randomUUID(), senha: b.password, nome: b.data?.nome || '' }; usuarios[b.email] = u;
      execSync(`psql -h /tmp -p 5433 -U postgres -d t -q -c "insert into auth.users(id,email,raw_user_meta_data) values ('${u.id}','${b.email}','{\\"nome\\":\\"${u.nome}\\"}')"`);
      return json(res, 200, sessao({ ...u, email: b.email }));
    }
    if (url.pathname.endsWith('/user')) { const tok = (req.headers.authorization || '').split('.')[1]; const p = JSON.parse(Buffer.from(tok || 'e30', 'base64url')); const email = Object.keys(usuarios).find(k => usuarios[k].id === p.sub); return json(res, 200, sessao({ ...usuarios[email], email }).user); }
    if (url.pathname.endsWith('/logout')) { res.writeHead(204); return res.end(); }
    return json(res, 404, {});
  }
  if (url.pathname.startsWith('/rest/v1')) {
    const r = await fetch('http://localhost:3009' + url.pathname.slice(8) + url.search, { method: req.method, headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => !['host', 'connection', 'content-length'].includes(k))), body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
    const h = {}; r.headers.forEach((v, k) => { if (!['content-encoding', 'transfer-encoding', 'connection'].includes(k)) h[k] = v; }); h['access-control-allow-origin'] = '*'; h['access-control-expose-headers'] = 'content-range';
    res.writeHead(r.status, h); return res.end(Buffer.from(await r.arrayBuffer()));
  }
  let p = url.pathname === '/' ? '/index.html' : url.pathname;
  if (p === '/js/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(`window.CRAQUE_CONFIG={SUPABASE_URL:'http://localhost:3010',SUPABASE_ANON_KEY:'${jwt({ role: 'anon' })}',GITHUB_REPO:'Phneom/craque-da-rodada'}`); }
  if (p === '/supabase.js') p = '/../../tmp/sbjs/package/dist/umd/supabase.js';
  const f = p.startsWith('/../../tmp') ? p.slice(5) : RAIZ + p.slice(1);
  if (!existsSync(f)) { res.writeHead(404); return res.end('404'); }
  const tipo = { html: 'text/html', js: 'text/javascript', css: 'text/css' }[f.split('.').pop()] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': tipo + '; charset=utf-8' }); res.end(readFileSync(f));
}).listen(3010, () => console.log('ok 3010'));
