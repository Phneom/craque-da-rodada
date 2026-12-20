// Cria dois times pela API como usuários comuns (igual o site faria)
import { jwt } from './jwt.mjs';
const B = 'http://localhost:3009';
async function req(tok, method, path, body, prefer) {
  const r = await fetch(B + path, { method, headers: { apikey: tok, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: prefer || 'return=representation' }, body: body && JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(path + ' ' + r.status + ' ' + t); return t ? JSON.parse(t) : null;
}
const svc = jwt({ role: 'service_role' });
const atl = await req(svc, 'GET', '/atletas?select=id,pos,preco,nota&ativo=eq.true&order=nota.desc');
function montar(semente) {
  const need = { GOL: 1, LAT: 2, ZAG: 2, MEI: 3, ATA: 3, TEC: 1 }; const tit = {}; let custo = 0; const usados = new Set();
  for (const p of ['ATA', 'MEI', 'GOL', 'ZAG', 'LAT', 'TEC']) { tit[p] = []; const c = atl.filter(a => a.pos === p);
    for (let i = 0; i < need[p]; i++) { const a = c.filter(x => !usados.has(x.id) && custo + +x.preco <= 100 - 4 * (12 - Object.values(tit).flat().length - 1)).sort((x, y) => (y.nota - x.nota) + (Math.random() - .5) * semente)[0]; usados.add(a.id); custo += +a.preco; tit[p].push(a.id); } }
  const res = {}; for (const p of ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA']) { const min = Math.min(...tit[p].map(id => +atl.find(a => a.id === id).preco)); const r = atl.filter(a => a.pos === p && !usados.has(a.id) && +a.preco <= min).sort((x, y) => y.nota - x.nota)[0]; if (r) res[p] = r.id; }
  return { esquema: '4-3-3', titulares: tit, reservas: res, capitao: tit.ATA[0], custo };
}
for (const [uid, nome, s] of [['11111111-1111-1111-1111-111111111111', 'Tabajara FC', 4], ['22222222-2222-2222-2222-222222222222', 'Ana United', 12]]) {
  const tok = jwt({ role: 'authenticated', sub: uid });
  const t = montar(s);
  await req(tok, 'POST', '/times', { user_id: uid, nome, esquema: t.esquema, titulares: t.titulares, reservas: t.reservas, capitao: t.capitao });
  console.log(nome, 'custo', t.custo.toFixed(2));
}
const ana = jwt({ role: 'authenticated', sub: '22222222-2222-2222-2222-222222222222' });
const liga = await req(ana, 'POST', '/ligas', { nome: 'Liga da Firma' });
console.log('liga', liga[0].codigo);
const pedro = jwt({ role: 'authenticated', sub: '11111111-1111-1111-1111-111111111111' });
console.log(await req(pedro, 'POST', '/rpc/entrar_liga', { p_codigo: liga[0].codigo.toLowerCase() }));
