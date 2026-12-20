// Robô do Craque da Rodada. Roda no GitHub Actions (ou no seu computador).
// Precisa das variáveis SUPABASE_URL e SUPABASE_SERVICE_KEY (chave service_role, NUNCA no site).
//
// Comandos:
//   node scripts/robo.mjs auto        -> o que o agendamento roda: no modo real, cuida da rodada atual
//   node scripts/robo.mjs simular     -> fecha o mercado, simula a rodada, pontua e abre a próxima (modo simulado)
//   node scripts/robo.mjs rodada      -> modo real: atualiza placares, fecha mercado no horário e pontua quando a rodada acaba
//   node scripts/robo.mjs calendario  -> busca a tabela da temporada na ESPN e passa a liga para o modo real
//   node scripts/robo.mjs elencos     -> atualiza clubes e elencos pela ESPN
//   node scripts/robo.mjs reiniciar   -> zera a temporada (pontos, preços, rodadas), mantendo usuários, times e ligas
//   node scripts/robo.mjs diagnostico -> mostra o que a ESPN está devolvendo (para conferir os nomes das estatísticas)

import { FORM, POS, r2, slug, precoBase, pontuar, novoPreco, validarEscalacao, pontuarTime, gerarTurnos, simularPartida, scoutsTecnico } from './motor.mjs';

const BASE = (process.env.SUPABASE_REST_URL || ((process.env.SUPABASE_URL || '').replace(/\/$/, '') + '/rest/v1'));
const KEY = process.env.SUPABASE_SERVICE_KEY;
const ESPN = process.env.ESPN_BASE || 'https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1';
const TEMPORADA_REAL = +(process.env.TEMPORADA || new Date().getFullYear());

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
function falha(msg) { console.error('ERRO:', msg); process.exit(1); }

// ---------------- Supabase (PostgREST) ----------------
// Chaves novas do Supabase (sb_secret_...) vão só no cabeçalho apikey; as antigas (JWT) também no Authorization
const cabecalhos = () => (KEY || '').startsWith('sb_') ? { apikey: KEY } : { apikey: KEY, Authorization: `Bearer ${KEY}` };
async function api(method, path, body, prefer) {
  const headers = { ...cabecalhos(), 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const txt = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${txt.slice(0, 400)}`);
  return txt ? JSON.parse(txt) : null;
}
const sel = (t, q = '') => api('GET', `/${t}?${q}`);
async function selTudo(t, q = '') {
  const out = []; const passo = 1000;
  for (let i = 0; ; i += passo) {
    const headers = { ...cabecalhos(), Range: `${i}-${i + passo - 1}` };
    const res = await fetch(`${BASE}/${t}?${q}`, { headers });
    if (!res.ok) throw new Error(`GET ${t} -> ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const rows = await res.json(); out.push(...rows);
    if (rows.length < passo) return out;
  }
}
async function upsert(t, rows, conflito, ignorar = false) {
  for (let i = 0; i < rows.length; i += 300) {
    await api('POST', `/${t}?on_conflict=${conflito}`, rows.slice(i, i + 300), `resolution=${ignorar ? 'ignore' : 'merge'}-duplicates,return=minimal`);
  }
}
const patch = (t, filtro, body) => api('PATCH', `/${t}?${filtro}`, body, 'return=minimal');
const del = (t, filtro) => api('DELETE', `/${t}?${filtro}`, undefined, 'return=minimal');

// ---------------- ESPN ----------------
async function espn(path) {
  for (let t = 1; t <= 3; t++) {
    try {
      const res = await fetch(ESPN + path, { headers: { 'User-Agent': 'craque-da-rodada (jogo entre amigos)' } });
      if (res.ok) return await res.json();
      log(`ESPN ${path} -> ${res.status}`);
    } catch (e) { log(`ESPN ${path} falhou: ${e.message}`); }
    await new Promise(r => setTimeout(r, 1500 * t));
  }
  throw new Error('ESPN não respondeu: ' + path);
}
// Tenta uma vez, sem insistir em erros 4xx (a ESPN devolve 400 para alguns intervalos)
async function espnTalvez(path) {
  try {
    const res = await fetch(ESPN + path, { headers: { 'User-Agent': 'craque-da-rodada (jogo entre amigos)' } });
    if (res.ok) return await res.json();
    if (res.status >= 500) { await new Promise(r => setTimeout(r, 1500)); const r2 = await fetch(ESPN + path); if (r2.ok) return await r2.json(); }
  } catch (e) { log(`ESPN ${path} falhou: ${e.message}`); }
  return null;
}
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
// Jogos entre duas datas: busca em blocos de 7 dias e, se a ESPN recusar, dia a dia
async function jogosEntre(ini, fim) {
  const todos = new Map(); const DIA = 864e5;
  for (let a = new Date(ini); a <= fim; a = new Date(a.getTime() + 7 * DIA)) {
    const b = new Date(Math.min(a.getTime() + 6 * DIA, fim.getTime()));
    let d = await espnTalvez(`/scoreboard?dates=${ymd(a)}-${ymd(b)}&limit=500`);
    let ev = d && d.events;
    if (!ev) { ev = []; for (let x = new Date(a); x <= b; x = new Date(x.getTime() + DIA)) { const r = await espnTalvez(`/scoreboard?dates=${ymd(x)}`); if (r && r.events) ev.push(...r.events); } }
    ev.forEach(e => todos.set(String(e.id), e));
  }
  return [...todos.values()];
}
const posDaEspn = ab => {
  const a = String(ab || '').toUpperCase();
  if (a === 'G' || a === 'GK') return 'GOL';
  if (/^(LB|RB|LWB|RWB|WB)/.test(a)) return 'LAT';
  if (a.startsWith('D') || /^(CB|CD)/.test(a)) return 'ZAG';
  if (a.startsWith('M') || /^(CM|DM|AM|LM|RM)/.test(a)) return 'MEI';
  return 'ATA';
};
const statusEspn = c => {
  const st = c?.status?.type || {};
  if (/POSTPONED|CANCELED|SUSPENDED/i.test(st.name || '')) return 'adiada';
  if (st.completed || st.state === 'post') return 'encerrada';
  if (st.state === 'in') return 'andamento';
  return 'agendada';
};
function numStat(stats, nomes) {
  for (const s of stats || []) {
    if (nomes.includes(s.name) || nomes.includes(s.abbreviation)) {
      const v = parseFloat(s.value ?? s.displayValue);
      if (!isNaN(v)) return v;
    }
  }
  return 0;
}
// Converte as estatísticas da ESPN nos scouts do jogo
function scoutsDaEspn(stats) {
  const g = numStat(stats, ['totalGoals', 'goals', 'G']);
  const sog = numStat(stats, ['shotsOnTarget', 'SOG', 'ST']);
  const sh = numStat(stats, ['totalShots', 'shots', 'SH', 'SHOT']);
  const ft = numStat(stats, ['hitWoodwork', 'woodwork']);
  const s = {
    G: g, A: numStat(stats, ['goalAssists', 'assists', 'A']),
    FT: ft, FD: Math.max(0, sog - g), FF: Math.max(0, sh - sog - ft),
    FS: numStat(stats, ['foulsSuffered', 'FA']), FC: numStat(stats, ['foulsCommitted', 'FC']),
    CA: numStat(stats, ['yellowCards', 'YC']), CV: numStat(stats, ['redCards', 'RC']),
    I: numStat(stats, ['offsides', 'OF']), DE: numStat(stats, ['saves', 'SV']),
    GS: numStat(stats, ['goalsConceded', 'GA']), GC: numStat(stats, ['ownGoals', 'OG']),
    DS: numStat(stats, ['totalTackles', 'effectiveTackles', 'tackles', 'TK']),
    PP: numStat(stats, ['penaltyKicksMissed', 'penaltyMissed']), DP: numStat(stats, ['penaltyKicksSaved', 'penaltySaved'])
  };
  for (const k in s) if (!s[k]) delete s[k];
  return s;
}
const jogou = e => {
  const sub = e.subbedIn;
  return !!(e.starter || (sub && (sub === true || sub.didSub)) || numStat(e.stats, ['appearances', 'APP']) > 0);
};

// ---------------- Mapeamento ESPN -> banco ----------------
const nomeParecido = (a, b) => { const x = slug(a), y = slug(b); return x === y || x.includes(y) || y.includes(x); };
function acharClube(clubes, t) {
  const porId = clubes.find(c => c.espn_id === String(t.id)); if (porId) return porId;
  const nomes = [t.displayName, t.shortDisplayName, t.name, t.location].filter(Boolean);
  return clubes.find(c => nomes.some(n => nomeParecido(n, c.nome))) || clubes.find(c => c.sigla && c.sigla === t.abbreviation) || null;
}
async function garantirClube(clubes, t) {
  let c = acharClube(clubes, t);
  if (c && c.espn_id !== String(t.id)) { await patch('clubes', `id=eq.${c.id}`, { espn_id: String(t.id) }); c.espn_id = String(t.id); }
  if (c) return c;
  let id = (t.abbreviation || slug(t.displayName).slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '');
  while (clubes.some(x => x.id === id)) id += 'X';
  c = { id, nome: t.shortDisplayName || t.displayName, sigla: id, cor1: '#' + (t.color || '333333'), cor2: '#ffffff', cor3: '#' + (t.alternateColor || 'ffffff'), forca: 72, tecnico: null, espn_id: String(t.id), ativo: true };
  await upsert('clubes', [c], 'id'); clubes.push(c);
  await upsert('atletas', [{ id: `${id}-tec`, nome: `Técnico do ${c.nome}`, clube_id: id, pos: 'TEC', nota: 69, preco: precoBase(69) }], 'id', true);
  log('Novo clube cadastrado:', c.nome);
  return c;
}
function acharAtleta(atletas, clubeId, a) {
  const porId = atletas.find(x => x.espn_id === String(a.id)); if (porId) return porId;
  const doClube = atletas.filter(x => x.clube_id === clubeId && x.pos !== 'TEC' && !x.espn_id);
  const nomes = [a.displayName, a.shortName, a.fullName, a.lastName].filter(Boolean);
  return doClube.find(x => nomes.some(n => slug(n) === slug(x.nome))) || doClube.find(x => nomes.some(n => nomeParecido(n, x.nome))) || null;
}

// ---------------- Estado da temporada ----------------
const estado = async () => (await sel('estado', 'id=eq.1'))[0] || falha('Tabela estado vazia: rode o seed.sql');
const regrasMap = async () => Object.fromEntries((await sel('regras', 'select=chave,pontos')).map(r => [r.chave, +r.pontos]));

async function fecharMercado(est) {
  // Guarda a escalação de todo mundo (mesmo se o admin já tiver fechado o mercado pelo site)
  if (est.status !== 'fechado') await patch('estado', 'id=eq.1', { status: 'fechado', atualizado: new Date().toISOString() });
  const times = await selTudo('times', 'select=*');
  const rows = times.map(t => ({ temporada: est.temporada, rodada: est.rodada, user_id: t.user_id, escalacao: { nome: t.nome, esquema: t.esquema, titulares: t.titulares, reservas: t.reservas, capitao: t.capitao, patrimonio: +t.patrimonio } }));
  if (rows.length) await upsert('escalacoes', rows, 'temporada,rodada,user_id', true);
  est.status = 'fechado';
  log(`Mercado fechado na rodada ${est.rodada}: ${rows.length} escalações guardadas`);
}

// Pontua a rodada a partir dos scouts e abre a próxima
async function processarRodada(est, partidas, scouts, opcoes = {}) {
  const regras = await regrasMap();
  const atletas = await selTudo('atletas', 'select=*');
  const porId = Object.fromEntries(atletas.map(a => [a.id, a]));
  for (const p of partidas) {
    if (p.status !== 'encerrada') continue;
    for (const [clube, pro, contra] of [[p.casa, p.gols_casa, p.gols_fora], [p.fora, p.gols_fora, p.gols_casa]]) {
      if (porId[`${clube}-tec`]) scouts[`${clube}-tec`] = scoutsTecnico(pro, contra);
    }
  }
  const pts = {};
  for (const id in scouts) if (porId[id]) pts[id] = pontuar(scouts[id], regras);
  await upsert('scouts', Object.keys(pts).map(id => ({ temporada: est.temporada, rodada: est.rodada, atleta_id: id, scouts: scouts[id], pontos: pts[id] })), 'temporada,rodada,atleta_id');

  const precoAntigo = {}; const posDe = {};
  const atualizados = atletas.map(a0 => {
    const a = { ...a0 }; precoAntigo[a.id] = +a.preco; posDe[a.id] = a.pos;
    const indisponivel = a.status === 'lesionado' || a.status === 'suspenso';
    const p = pts[a.id];
    if (p == null) { a.variacao = 0; a.ultima = null; }
    else {
      const n = novoPreco(+a.preco, p);
      a.variacao = r2(n - a.preco); a.preco = n; a.jogos = a.jogos + 1;
      a.media = r2((a.media * (a.jogos - 1) + p) / a.jogos); a.ultima = p;
      const tot = { ...(a.scouts_total || {}) }; for (const k in scouts[a.id]) tot[k] = (tot[k] || 0) + scouts[a.id][k]; a.scouts_total = tot;
    }
    if (indisponivel) { a.fora = Math.max(0, a.fora - 1); if (a.fora === 0) a.status = 'ok'; }
    const s = scouts[a.id];
    if (s && a.pos !== 'TEC') {
      if (s.CV) { a.status = 'suspenso'; a.fora = 1; }
      else if (s.CA) { a.amarelos += s.CA; if (a.amarelos >= 3) { a.status = 'suspenso'; a.fora = 1; a.amarelos = 0; } }
      if (opcoes.lesoes && a.status === 'ok' && Math.random() < 0.012) { a.status = 'lesionado'; a.fora = 1 + Math.floor(Math.random() * 3); }
    }
    return a;
  });
  await upsert('atletas', atualizados, 'id');
  const precoNovo = Object.fromEntries(atualizados.map(a => [a.id, +a.preco]));

  const escs = await selTudo('escalacoes', `temporada=eq.${est.temporada}&rodada=eq.${est.rodada}&select=*`);
  const times = Object.fromEntries((await selTudo('times', 'select=user_id,patrimonio,pontos_total')).map(t => [t.user_id, t]));
  for (const e of escs) {
    const esc = e.escalacao;
    const inv = validarEscalacao(esc, precoAntigo, posDe);
    const r = inv ? { tot: 0, det: [] } : pontuarTime(esc, pts);
    const ids = POS.flatMap(p => (esc.titulares?.[p] || []).filter(Boolean));
    const dpat = inv ? 0 : r2(ids.reduce((s, id) => s + (precoNovo[id] ?? 0) - (precoAntigo[id] ?? 0), 0));
    await upsert('escalacoes', [{ ...e, pontos: r.tot, variacao: dpat, detalhe: r.det, invalida: inv }], 'temporada,rodada,user_id');
    const t = times[e.user_id];
    if (t) await patch('times', `user_id=eq.${e.user_id}`, { patrimonio: r2(+t.patrimonio + dpat), pontos_total: r2(+t.pontos_total + r.tot) });
  }
  await upsert('partidas', partidas.map(p => ({ id: p.id, temporada: p.temporada, rodada: p.rodada, casa: p.casa, fora: p.fora, inicio: p.inicio, gols_casa: p.gols_casa, gols_fora: p.gols_fora, status: p.status, espn_id: p.espn_id })), 'id');

  const prox = est.rodada + 1;
  const proximas = await sel('partidas', `temporada=eq.${est.temporada}&rodada=eq.${prox}&select=inicio&order=inicio.asc.nullslast&limit=1`);
  const fim = prox > 38 || !proximas.length;
  await patch('estado', 'id=eq.1', { rodada: fim ? est.rodada : prox, status: fim ? 'fim' : 'aberto', fechamento: fim ? null : (proximas[0].inicio || null), atualizado: new Date().toISOString() });
  log(`Rodada ${est.rodada} pontuada: ${Object.keys(pts).length} atletas, ${escs.length} times. ${fim ? 'Temporada encerrada.' : 'Mercado aberto para a rodada ' + prox + '.'}`);
}

// ---------------- Comandos ----------------
async function garantirTabelaSimulada(est) {
  const tem = await sel('partidas', `temporada=eq.${est.temporada}&select=id&limit=1`);
  if (tem.length) return;
  const clubes = await sel('clubes', 'ativo=eq.true&select=id&order=id');
  const turnos = gerarTurnos(clubes.map(c => c.id), est.temporada);
  const rows = [];
  turnos.forEach((js, i) => js.forEach(([casa, fora]) => rows.push({ temporada: est.temporada, rodada: i + 1, casa, fora, status: 'agendada' })));
  await api('POST', '/partidas', rows, 'return=minimal');
  log(`Tabela simulada criada: ${turnos.length} rodadas`);
}

async function cmdSimular() {
  const est = await estado();
  if (est.modo !== 'simulado') falha('A liga está no modo real. Para simular, rode "reiniciar" com modo simulado.');
  if (est.status === 'fim') return log('Temporada encerrada. Rode "reiniciar" para começar outra.');
  await garantirTabelaSimulada(est);
  await fecharMercado(est);
  const [clubes, atletas, partidas] = await Promise.all([sel('clubes', 'select=*'), selTudo('atletas', 'ativo=eq.true&select=*'), sel('partidas', `temporada=eq.${est.temporada}&rodada=eq.${est.rodada}&select=*`)]);
  const cl = Object.fromEntries(clubes.map(c => [c.id, { ...c, forca: +c.forca }]));
  const scouts = {};
  for (const p of partidas) {
    const r = simularPartida(cl[p.casa], atletas.filter(a => a.clube_id === p.casa), cl[p.fora], atletas.filter(a => a.clube_id === p.fora));
    Object.assign(scouts, r.sc);
    p.gols_casa = r.gc; p.gols_fora = r.gf; p.status = 'encerrada';
    log(`${p.casa} ${r.gc} x ${r.gf} ${p.fora}`);
  }
  await processarRodada(est, partidas, scouts, { lesoes: true });
}

async function cmdCalendario() {
  const temporada = TEMPORADA_REAL;
  const clubes = await sel('clubes', 'select=*');
  log(`Buscando os jogos de ${temporada} na ESPN (pode levar alguns minutos)...`);
  const eventos = (await jogosEntre(new Date(Date.UTC(temporada, 0, 1)), new Date(Date.UTC(temporada, 11, 31)))).filter(e => (e.season?.year ?? temporada) === temporada);
  if (eventos.length < 100) return log(`A ESPN ainda não publicou a tabela de ${temporada} (${eventos.length} jogos). A liga continua como está.`);
  eventos.sort((a, b) => new Date(a.date) - new Date(b.date));
  const cont = {}; const rows = [];
  for (const e of eventos) {
    const comp = e.competitions?.[0]; if (!comp) continue;
    const h = comp.competitors.find(c => c.homeAway === 'home'), a = comp.competitors.find(c => c.homeAway === 'away');
    const ch = await garantirClube(clubes, h.team), ca = await garantirClube(clubes, a.team);
    const rodada = Math.max(cont[ch.id] || 0, cont[ca.id] || 0) + 1; cont[ch.id] = cont[ca.id] = rodada;
    const st = statusEspn(comp);
    rows.push({ temporada, rodada, casa: ch.id, fora: ca.id, inicio: e.date, status: st, gols_casa: st === 'agendada' ? null : +h.score || 0, gols_fora: st === 'agendada' ? null : +a.score || 0, espn_id: String(e.id) });
  }
  const est = await estado();
  if (est.modo === 'simulado' && est.temporada === temporada && est.rodada > 1) falha('Há rodadas simuladas nesta temporada. Rode "reiniciar" antes de passar para o modo real.');
  await upsert('partidas', rows, 'espn_id');
  const ids = new Set(rows.map(r => r.casa).concat(rows.map(r => r.fora)));
  for (const c of clubes) if (c.ativo !== ids.has(c.id)) await patch('clubes', `id=eq.${c.id}`, { ativo: ids.has(c.id) });
  const primeira = rows.filter(r => r.rodada === 1).map(r => r.inicio).sort()[0];
  if (est.temporada !== temporada || est.modo !== 'real') {
    await patch('estado', 'id=eq.1', { temporada, rodada: 1, status: 'aberto', modo: 'real', fechamento: primeira, atualizado: new Date().toISOString() });
  }
  log(`Calendário ${temporada}: ${rows.length} jogos em ${Math.max(...rows.map(r => r.rodada))} rodadas. Modo real ativado.`);
}

async function cmdElencos() {
  const clubes = await sel('clubes', 'select=*');
  const atletas = await selTudo('atletas', 'select=*');
  const data = await espn('/teams');
  const times = data.sports?.[0]?.leagues?.[0]?.teams?.map(t => t.team) || [];
  if (!times.length) return log('A ESPN não devolveu clubes.');
  let novos = 0, ligados = 0;
  for (const t of times) {
    const c = await garantirClube(clubes, t);
    let r; try { r = await espn(`/teams/${t.id}/roster`); } catch (e) { log(e.message); continue; }
    const lista = (r.athletes || []).flatMap(x => x.items ? x.items : [x]);
    if (!lista.length) continue;
    const vistos = new Set();
    const rows = [];
    for (const a of lista) {
      let at = acharAtleta(atletas, c.id, a);
      if (at) { if (at.espn_id !== String(a.id)) { at.espn_id = String(a.id); ligados++; } at.clube_id = c.id; at.ativo = true; rows.push(at); }
      else {
        const pos = posDaEspn(a.position?.abbreviation);
        at = { id: `E${a.id}`, espn_id: String(a.id), nome: a.displayName || a.fullName, clube_id: c.id, pos, nota: 70, preco: precoBase(70), media: 0, jogos: 0, ultima: null, variacao: 0, status: 'ok', fora: 0, amarelos: 0, scouts_total: {}, ativo: true };
        atletas.push(at); rows.push(at); novos++;
      }
      vistos.add(at.id);
    }
    for (const at of atletas) if (at.clube_id === c.id && at.pos !== 'TEC' && !vistos.has(at.id) && at.ativo) { at.ativo = false; rows.push(at); }
    await upsert('atletas', rows, 'id');
  }
  log(`Elencos atualizados: ${ligados} atletas ligados à ESPN, ${novos} novos.`);
}

async function cmdRodada() {
  const est = await estado();
  if (est.modo !== 'real') return log('Liga no modo simulado: nada a fazer automaticamente.');
  if (est.status === 'fim') return log('Temporada encerrada.');
  const partidas = await sel('partidas', `temporada=eq.${est.temporada}&rodada=eq.${est.rodada}&select=*&order=inicio.asc`);
  if (!partidas.length) return log('Nenhuma partida nesta rodada. Rode "calendario".');
  const datas = partidas.map(p => p.inicio).filter(Boolean).sort();
  const DIA = 864e5;
  const evs = await jogosEntre(new Date(new Date(datas[0]).getTime() - DIA), new Date(new Date(datas[datas.length - 1]).getTime() + DIA));
  for (const e of evs) {
    const p = partidas.find(x => x.espn_id === String(e.id)); if (!p) continue;
    const comp = e.competitions[0];
    p.status = statusEspn(comp);
    p.inicio = e.date;
    if (p.status !== 'agendada') {
      p.gols_casa = +comp.competitors.find(c => c.homeAway === 'home').score || 0;
      p.gols_fora = +comp.competitors.find(c => c.homeAway === 'away').score || 0;
    }
  }
  await upsert('partidas', partidas, 'id');
  const agora = Date.now();
  const fechamento = est.fechamento ? new Date(est.fechamento).getTime() : new Date(datas[0]).getTime();
  if (est.status === 'aberto' && agora >= fechamento) await fecharMercado(est);
  const pendentes = partidas.filter(p => p.status === 'agendada' || p.status === 'andamento');
  if (est.status !== 'fechado' || pendentes.length) return log(`Rodada ${est.rodada}: ${partidas.length - pendentes.length}/${partidas.length} jogos encerrados. Mercado ${est.status}.`);

  const atletas = await selTudo('atletas', 'select=*');
  const clubes = await sel('clubes', 'select=*');
  const scouts = {};
  for (const p of partidas.filter(x => x.status === 'encerrada')) {
    const s = await espn(`/summary?event=${p.espn_id}`);
    for (const lado of s.rosters || []) {
      const c = acharClube(clubes, lado.team || {}); if (!c) continue;
      const sofreu = c.id === p.casa ? p.gols_fora : p.gols_casa;
      for (const e of lado.roster || []) {
        if (!jogou(e)) continue;
        let at = acharAtleta(atletas, c.id, e.athlete || {});
        if (!at) {
          const a = e.athlete || {};
          at = { id: `E${a.id}`, espn_id: String(a.id), nome: a.displayName || 'Atleta', clube_id: c.id, pos: posDaEspn(e.position?.abbreviation), nota: 70, preco: precoBase(70), media: 0, jogos: 0, ultima: null, variacao: 0, status: 'ok', fora: 0, amarelos: 0, scouts_total: {}, ativo: true };
          await upsert('atletas', [at], 'id'); atletas.push(at);
        } else if (!at.espn_id) { at.espn_id = String(e.athlete.id); await patch('atletas', `id=eq.${at.id}`, { espn_id: at.espn_id }); }
        const sc = scoutsDaEspn(e.stats);
        if (sofreu === 0 && ['GOL', 'LAT', 'ZAG'].includes(at.pos)) sc.SG = 1;
        if (at.pos !== 'GOL') { delete sc.DE; delete sc.GS; delete sc.DP; }
        scouts[at.id] = sc;
      }
    }
  }
  await processarRodada(est, partidas, scouts);
}

async function cmdReiniciar() {
  const est = await estado();
  const modo = process.env.MODO === 'real' ? 'real' : 'simulado';
  const temporada = modo === 'real' ? TEMPORADA_REAL : est.temporada;
  await del('escalacoes', `temporada=eq.${est.temporada}`);
  await del('scouts', `temporada=eq.${est.temporada}`);
  if (modo === 'simulado') await del('partidas', `temporada=eq.${temporada}&espn_id=is.null`);
  const atletas = await selTudo('atletas', 'select=*');
  await upsert('atletas', atletas.map(a => ({ ...a, preco: precoBase(a.nota), media: 0, jogos: 0, ultima: null, variacao: 0, status: 'ok', fora: 0, amarelos: 0, scouts_total: {} })), 'id');
  await patch('times', 'user_id=not.is.null', { patrimonio: 100, pontos_total: 0 });
  await patch('estado', 'id=eq.1', { temporada, rodada: 1, status: 'aberto', modo, fechamento: null, atualizado: new Date().toISOString() });
  log(`Temporada reiniciada no modo ${modo}.`);
  if (modo === 'real') await cmdCalendario();
}

async function cmdDiagnostico() {
  const t = await espn('/teams');
  const times = t.sports?.[0]?.leagues?.[0]?.teams || [];
  log(`ESPN /teams: ${times.length} clubes. Ex.:`, times.slice(0, 3).map(x => `${x.team.id} ${x.team.displayName} (${x.team.abbreviation})`).join(' | '));
  const hoje = new Date();
  const evs = await jogosEntre(new Date(hoje.getTime() - 45 * 864e5), hoje);
  log(`Jogos encontrados nos últimos 45 dias: ${evs.length}`);
  const ev = evs.filter(e => statusEspn(e.competitions?.[0]) === 'encerrada').pop();
  if (!ev) return log('Nenhum jogo encerrado encontrado para inspecionar.');
  log('Jogo de exemplo:', ev.name, ev.date);
  const s = await espn(`/summary?event=${ev.id}`);
  const r = s.rosters?.[0]; const e = r?.roster?.find(jogou);
  if (!e) return log('Resumo sem escalações (rosters). Chaves do resumo:', Object.keys(s).join(', '));
  log('Campos do atleta:', Object.keys(e).join(', '));
  log('Estatísticas:', (e.stats || []).map(x => `${x.name}=${x.value}`).join(', '));
  log('Scouts convertidos:', JSON.stringify(scoutsDaEspn(e.stats)));
}

const cmd = process.argv[2] || 'auto';
if (!KEY && cmd !== 'diagnostico') falha('Defina SUPABASE_URL e SUPABASE_SERVICE_KEY (Secrets do GitHub).');
const comandos = { auto: cmdRodada, simular: cmdSimular, rodada: cmdRodada, calendario: cmdCalendario, elencos: cmdElencos, reiniciar: cmdReiniciar, diagnostico: cmdDiagnostico };
if (!comandos[cmd]) falha('Comando desconhecido: ' + cmd);
comandos[cmd]().catch(e => falha(e.message));
