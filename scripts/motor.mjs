// Motor do jogo: preços, pontuação, simulação de partidas e tabela de jogos.
// Usado pelo robô (scripts/robo.mjs) e pelo gerador do seed.

export const FORM = {
  '3-4-3': { LAT: 0, ZAG: 3, MEI: 4, ATA: 3 }, '3-5-2': { LAT: 0, ZAG: 3, MEI: 5, ATA: 2 },
  '4-3-3': { LAT: 2, ZAG: 2, MEI: 3, ATA: 3 }, '4-4-2': { LAT: 2, ZAG: 2, MEI: 4, ATA: 2 },
  '4-5-1': { LAT: 2, ZAG: 2, MEI: 5, ATA: 1 }, '5-3-2': { LAT: 2, ZAG: 3, MEI: 3, ATA: 2 },
  '5-4-1': { LAT: 2, ZAG: 3, MEI: 4, ATA: 1 }
};
export const POS = ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA', 'TEC'];

// [nome, pontos, grupo]
export const REGRAS_PADRAO = {
  G: ['Gol', 8, 'atk'], A: ['Assistência', 5, 'atk'], FT: ['Finalização na trave', 3, 'atk'],
  FD: ['Finalização defendida', 1.2, 'atk'], FF: ['Finalização para fora', 0.8, 'atk'],
  FS: ['Falta sofrida', 0.5, 'atk'], PS: ['Pênalti sofrido', 1, 'atk'], I: ['Impedimento', -0.1, 'atk'],
  PP: ['Pênalti perdido', -4, 'atk'], DS: ['Desarme', 1.2, 'def'], SG: ['Jogo sem sofrer gol (GOL, LAT, ZAG)', 5, 'def'],
  DE: ['Defesa (goleiro)', 1.3, 'def'], DP: ['Defesa de pênalti', 7, 'def'], GS: ['Gol sofrido (goleiro)', -1, 'def'],
  GC: ['Gol contra', -3, 'def'], CV: ['Cartão vermelho', -3, 'def'], CA: ['Cartão amarelo', -1, 'def'],
  FC: ['Falta cometida', -0.3, 'def'], PC: ['Pênalti cometido', -1, 'def'],
  V: ['Vitória (técnico)', 5, 'tec'], E: ['Empate (técnico)', 1, 'tec'], D: ['Derrota (técnico)', -2, 'tec'],
  ST: ['Sem sofrer gol (técnico)', 2, 'tec']
};

export const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const r2 = x => Math.round(x * 100) / 100;
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
export const precoBase = nota => Math.max(1.5, +(1 + ((nota - 62) / 26) ** 2 * 22).toFixed(2));

// ---------- Pontuação ----------
export function pontuar(scouts, regras) {
  return r2(Object.keys(scouts).reduce((t, k) => t + (regras[k] ?? 0) * scouts[k], 0));
}

// Novo preço depois da rodada (quem pontua acima do esperado para o preço valoriza)
export function novoPreco(preco, pts) {
  const esperado = 0.6 + preco * 0.33;
  let d = (pts - esperado) * 0.11 * (1 + preco / 14);
  d = cl(d, -preco * 0.16, preco * 0.22);
  return Math.max(1, r2(preco + d));
}

export function validarEscalacao(esc, precos, posDe) {
  const f = FORM[esc.esquema];
  if (!f) return 'esquema inválido';
  const need = { GOL: 1, ...f, TEC: 1 };
  let custo = 0;
  for (const p of POS) {
    const arr = (esc.titulares && esc.titulares[p]) || [];
    const ok = arr.filter(Boolean);
    if (ok.length < need[p]) return 'time incompleto';
    for (const id of ok) {
      if (posDe[id] !== p) return 'atleta fora de posição';
      custo += precos[id] ?? 0;
    }
  }
  if (custo > (esc.patrimonio ?? 100) + 0.001) return 'acima do patrimônio';
  return null;
}

// Pontos de um time: reserva entra no lugar do titular que não jogou; capitão vale 1,5x
export function pontuarTime(esc, pts) {
  let tot = 0; const det = []; const usados = new Set();
  for (const p of POS) {
    for (const id of ((esc.titulares && esc.titulares[p]) || [])) {
      if (!id) continue;
      let v = pts[id], sub = null;
      if (v == null && p !== 'TEC') {
        const r = esc.reservas && esc.reservas[p];
        if (r && pts[r] != null && !usados.has(r)) { sub = r; v = pts[r]; usados.add(r); }
      }
      const cap = id === esc.capitao && !sub && v != null;
      const val = r2((v ?? 0) * (cap ? 1.5 : 1));
      tot += val;
      det.push({ id, sub, p: v ?? null, v: val, cap });
    }
  }
  return { tot: r2(tot), det };
}

// ---------- Tabela de jogos (turno e returno) ----------
export function gerarTurnos(ids, seed = 2027) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const a0 = ids.slice();
  for (let i = a0.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a0[i], a0[j]] = [a0[j], a0[i]]; }
  if (a0.length % 2) a0.push(null);
  const n = a0.length; let a = a0.slice(); const R = [];
  for (let r = 0; r < n - 1; r++) {
    const js = [];
    for (let i = 0; i < n / 2; i++) {
      let h = a[i], w = a[n - 1 - i];
      if (h == null || w == null) continue;
      if ((r + i) % 2) [h, w] = [w, h];
      js.push([h, w]);
    }
    R.push(js); a = [a[0], a[n - 1], ...a.slice(1, n - 1)];
  }
  return R.concat(R.map(js => js.map(([h, w]) => [w, h])));
}

// ---------- Simulação de partida (modo simulado / pré-temporada) ----------
const rnd = Math.random;
const poi = l => { const L = Math.exp(-l); let k = 0, p = 1; do { k++; p *= rnd(); } while (p > L); return k - 1; };
const pickW = (arr, w) => {
  let t = 0; const ws = arr.map(x => { const v = Math.max(0, w(x)); t += v; return v; });
  if (t <= 0) return arr[Math.floor(rnd() * arr.length)];
  let q = rnd() * t; for (let i = 0; i < arr.length; i++) { q -= ws[i]; if (q <= 0) return arr[i]; }
  return arr[arr.length - 1];
};
const WG = { GOL: 0, LAT: .5, ZAG: .45, MEI: 1.6, ATA: 3.2 }, WA = { GOL: .02, LAT: 1.6, ZAG: .4, MEI: 3, ATA: 2 }, WS = { GOL: 0, LAT: .6, ZAG: .5, MEI: 1.6, ATA: 2.6 };
const RT = { DS: { GOL: 0, LAT: 1.5, ZAG: 1.4, MEI: 1.6, ATA: .45 }, FS: { GOL: .1, LAT: .8, ZAG: .4, MEI: 1.2, ATA: 1.3 }, FC: { GOL: .1, LAT: 1, ZAG: 1.1, MEI: 1.2, ATA: .8 }, I: { GOL: 0, LAT: .02, ZAG: 0, MEI: .12, ATA: .5 } };

export function escalarClube(elenco, ruido) {
  const need = { GOL: 1, LAT: 2, ZAG: 2, MEI: 3, ATA: 3 };
  const pool = elenco.filter(a => a.pos !== 'TEC' && a.status === 'ok' && a.ativo !== false);
  const sc = a => a.nota + (ruido ? rnd() * 7 : 0); const xi = []; const usados = new Set();
  for (const p in need) pool.filter(a => a.pos === p).sort((a, b) => sc(b) - sc(a)).slice(0, need[p]).forEach(a => { xi.push(a); usados.add(a.id); });
  const resto = pool.filter(a => !usados.has(a.id) && a.pos !== 'GOL').sort((a, b) => sc(b) - sc(a));
  while (xi.length < 11 && resto.length) xi.push(resto.shift());
  return { xi, subs: resto.slice(0, 3) };
}

// clube: {id, forca}; elenco: atletas do clube. Devolve placar e scouts por atleta.
export function simularPartida(casa, elCasa, fora, elFora) {
  const sc = {};
  const add = (id, k, v = 1) => { const s = sc[id] || (sc[id] = {}); s[k] = (s[k] || 0) + v; };
  const lado = (clube, elenco) => {
    const L = escalarClube(elenco, true);
    const on = L.xi.map(a => ({ id: a.id, pos: a.pos, r: a.nota, m: 90 }));
    on.filter(p => p.pos !== 'GOL').sort(() => rnd() - .5).slice(0, L.subs.length).forEach(p => p.m = 65);
    L.subs.forEach(a => on.push({ id: a.id, pos: a.pos, r: a.nota, m: 25 }));
    on.forEach(p => sc[p.id] = sc[p.id] || {});
    const media = ps => ps.reduce((s, p) => s + p.r, 0) / Math.max(1, ps.length);
    const fase = clube.forca - media(elenco.filter(a => a.pos !== 'TEC').map(a => ({ r: a.nota })));
    const st = on.filter(p => p.m >= 65);
    return { clube, on, g: 0, atk: media(st.filter(p => p.pos === 'MEI' || p.pos === 'ATA')) + fase, def: media(st.filter(p => p.pos !== 'MEI' && p.pos !== 'ATA')) + fase };
  };
  const H = lado(casa, elCasa), A = lado(fora, elFora);
  const xgH = cl(1.02 * Math.exp((H.atk - A.def) / 16) * 1.1, .25, 3.2), xgA = cl(1.02 * Math.exp((A.atk - H.def) / 16) * .9, .2, 3);
  const gk = T => T.on.find(p => p.pos === 'GOL');
  const ataque = (T, O, xg) => {
    const w = t => p => t[p.pos] * p.r * p.m / 90;
    for (let i = poi(xg); i > 0; i--) { const s = pickW(T.on, w(WG)); add(s.id, 'G'); T.g++; if (rnd() < .7) add(pickW(T.on.filter(p => p !== s), w(WA)).id, 'A'); }
    if (rnd() < .13) {
      const ofensivos = T.on.filter(p => p.pos === 'ATA' || p.pos === 'MEI');
      if (ofensivos.length) {
        add(pickW(ofensivos, w(WS)).id, 'PS');
        add(pickW(O.on.filter(p => p.pos !== 'GOL'), p => ({ LAT: 1, ZAG: 1.4, MEI: .6, ATA: .15 })[p.pos] * p.m).id, 'PC');
        const tk = ofensivos.slice().sort((x, y) => y.r - x.r)[0]; const q = rnd();
        if (q < .76) { add(tk.id, 'G'); T.g++; } else { add(tk.id, 'PP'); if (q < .9) { const g = gk(O); if (g) add(g.id, 'DP'); } }
      }
    }
    if (rnd() < .03) { const d = O.on.filter(p => p.pos === 'ZAG' || p.pos === 'LAT'); if (d.length) { add(pickW(d, p => p.m).id, 'GC'); T.g++; } }
    for (let i = poi(2.4 + xg * 4.5); i > 0; i--) {
      const s = pickW(T.on, w(WS)); const q = rnd();
      if (q < .07) add(s.id, 'FT'); else if (q < .45) { add(s.id, 'FD'); const g = gk(O); if (g) add(g.id, 'DE'); } else add(s.id, 'FF');
    }
  };
  ataque(H, A, xgH); ataque(A, H, xgA);
  for (const T of [H, A]) for (const p of T.on) {
    const f = p.m / 90, q = .85 + (p.r - 70) / 60;
    for (const k of ['DS', 'FS', 'FC', 'I']) { const v = poi(RT[k][p.pos] * f * (k === 'DS' || k === 'FS' ? q : 1)); if (v) add(p.id, k, v); }
    const fc = sc[p.id].FC || 0;
    if (rnd() < (.05 + .04 * fc) * f) add(p.id, 'CA');
    if (rnd() < .011 * f) add(p.id, 'CV');
  }
  for (const [T, O] of [[H, A], [A, H]]) {
    if (O.g === 0) T.on.forEach(p => { if (p.m >= 45 && ['GOL', 'LAT', 'ZAG'].includes(p.pos)) add(p.id, 'SG'); });
    const g = gk(T); if (g && O.g) add(g.id, 'GS', O.g);
  }
  return { gc: H.g, gf: A.g, sc, jogaram: [...H.on, ...A.on].map(p => p.id) };
}

// Scouts do técnico a partir do placar
export function scoutsTecnico(golsPro, golsContra) {
  const s = {}; s[golsPro > golsContra ? 'V' : golsPro < golsContra ? 'D' : 'E'] = 1;
  if (golsContra === 0) s.ST = 1;
  return s;
}
