// Gera supabase/seed.sql a partir de scripts/elencos.mjs
// Uso: node scripts/gerar-seed.mjs
import { writeFileSync } from 'node:fs';
import { CLUBES } from './elencos.mjs';
import { precoBase, slug, REGRAS_PADRAO } from './motor.mjs';

const q = s => s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`;
const linhas = [];
linhas.push('-- Gerado por scripts/gerar-seed.mjs. Rode depois do schema.sql.');
linhas.push('begin;');

for (const c of CLUBES) {
  const atl = [];
  for (const grupo of c.el.split('|')) {
    const [pos, lista] = grupo.split(':');
    for (const x of lista.split(',')) {
      const m = x.trim().match(/^(.*)\s(\d+)$/);
      atl.push({ id: `${c.id}-${slug(m[1])}`, nome: m[1], pos, nota: +m[2] });
    }
  }
  const forca = +(atl.reduce((s, a) => s + a.nota, 0) / atl.length + c.f).toFixed(2);
  linhas.push(`insert into public.clubes(id,nome,sigla,cor1,cor2,cor3,forca,tecnico) values (${q(c.id)},${q(c.n)},${q(c.id)},${q(c.c[0])},${q(c.c[1])},${q(c.c[2])},${forca},${q(c.tec)})
  on conflict (id) do update set nome=excluded.nome, cor1=excluded.cor1, cor2=excluded.cor2, cor3=excluded.cor3, forca=excluded.forca, tecnico=excluded.tecnico;`);
  atl.push({ id: `${c.id}-tec`, nome: c.tec, pos: 'TEC', nota: Math.round(forca) - 3 });
  const vals = atl.map(a => `(${q(a.id)},${q(a.nome)},${q(c.id)},${q(a.pos)},${a.nota},${precoBase(a.nota)})`).join(',\n  ');
  linhas.push(`insert into public.atletas(id,nome,clube_id,pos,nota,preco) values\n  ${vals}\n  on conflict (id) do nothing;`);
}

linhas.push('insert into public.regras(chave,nome,grupo,pontos) values\n  ' +
  Object.entries(REGRAS_PADRAO).map(([k, [n, p, g]]) => `(${q(k)},${q(n)},${q(g)},${p})`).join(',\n  ') +
  '\n  on conflict (chave) do nothing;');
linhas.push(`insert into public.estado(id,temporada,rodada,status,modo) values (1,2027,1,'aberto','simulado') on conflict (id) do nothing;`);
linhas.push('commit;');
writeFileSync(new URL('../supabase/seed.sql', import.meta.url), linhas.join('\n') + '\n');
console.log('seed.sql gerado');
