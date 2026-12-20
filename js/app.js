// Craque da Rodada · site (GitHub Pages + Supabase)
(() => {
const C = window.CRAQUE_CONFIG || {};
const FORM = { '3-4-3': { LAT: 0, ZAG: 3, MEI: 4, ATA: 3 }, '3-5-2': { LAT: 0, ZAG: 3, MEI: 5, ATA: 2 }, '4-3-3': { LAT: 2, ZAG: 2, MEI: 3, ATA: 3 }, '4-4-2': { LAT: 2, ZAG: 2, MEI: 4, ATA: 2 }, '4-5-1': { LAT: 2, ZAG: 2, MEI: 5, ATA: 1 }, '5-3-2': { LAT: 2, ZAG: 3, MEI: 3, ATA: 2 }, '5-4-1': { LAT: 2, ZAG: 3, MEI: 4, ATA: 1 } };
const POS = ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA', 'TEC'];
const POSN = { GOL: 'Goleiro', LAT: 'Lateral', ZAG: 'Zagueiro', MEI: 'Meia', ATA: 'Atacante', TEC: 'Técnico' };
const BANCO = ['GOL', 'LAT', 'ZAG', 'MEI', 'ATA'];

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => 'C$ ' + (+n || 0).toFixed(2).replace('.', ',');
const fmt = n => n == null ? '–' : (Math.round(n * 100) / 100).toFixed(2).replace('.', ',');
const sgn = n => (n > 0 ? '+' : '') + fmt(n);
const r2 = x => Math.round(x * 100) / 100;
const slug = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const vazio = f => ({ GOL: [null], LAT: Array(FORM[f].LAT).fill(null), ZAG: Array(FORM[f].ZAG).fill(null), MEI: Array(FORM[f].MEI).fill(null), ATA: Array(FORM[f].ATA).fill(null), TEC: [null] });
const resVazio = () => ({ GOL: null, LAT: null, ZAG: null, MEI: null, ATA: null });

let sb = null;
const S = { sessao: null, perfil: null, est: null, regras: {}, regrasLista: [], clubes: {}, A: {}, ids: [], partidas: [], time: null, T: null, sujo: false, salvando: false,
  ult: 0, scoutsUlt: {}, minhaEsc: null, ligas: [], ligaSel: '', ranking: null, carregando: false, erro: null, recup: false, carregadoEm: 0, prov: new Set() };
const TABS = [['time', 'Meu time'], ['mercado', 'Mercado'], ['rodada', 'Rodada'], ['ligas', 'Ligas'], ['tabela', 'Brasileirão'], ['regras', 'Regras']];
let TAB = (location.hash.slice(1) || 'time');
const F = { pos: '', clube: '', ord: 'media', q: '', alvo: null, lim: 60 };

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.k); toast.k = setTimeout(() => t.classList.remove('on'), 3000); }
function modal(h) { $('#sheet').innerHTML = h; $('#ov').classList.add('on'); }
function fecha() { $('#ov').classList.remove('on'); }
const badge = cid => { const c = S.clubes[cid] || { sigla: cid, cor1: '#555', cor2: '#fff', cor3: '#fff' }; return `<span class="bd" style="--c1:${esc(c.cor1)};--c2:${esc(c.cor2)};--c3:${esc(c.cor3)}">${esc(c.sigla || cid)}</span>`; };
const nomeClube = cid => (S.clubes[cid] && S.clubes[cid].nome) || cid;
const erroMsg = e => (e && (e.message || e.error_description)) || String(e);

// ---------------- Carregamento ----------------
async function tudo(q) { const out = []; for (let i = 0; ; i += 1000) { const { data, error } = await q().range(i, i + 999); if (error) throw error; out.push(...data); if (data.length < 1000) return out; } }
async function carregar() {
  S.carregando = true; S.erro = null; render();
  try {
    const uid = S.sessao.user.id;
    const [e, r, c, p, t, l] = await Promise.all([
      sb.from('estado').select('*').eq('id', 1).single(), sb.from('regras').select('*'), sb.from('clubes').select('*'),
      sb.from('profiles').select('*').eq('id', uid).maybeSingle(), sb.from('times').select('*').eq('user_id', uid).maybeSingle(),
      sb.from('ligas').select('*').order('criada')]);
    for (const x of [e, r, c, p, t, l]) if (x.error) throw x.error;
    S.est = e.data; S.perfil = p.data; S.time = t.data; S.ligas = l.data;
    S.regrasLista = r.data; S.regras = Object.fromEntries(r.data.map(x => [x.chave, +x.pontos]));
    S.clubes = Object.fromEntries(c.data.map(x => [x.id, x]));
    const atl = await tudo(() => sb.from('atletas').select('id,nome,clube_id,pos,nota,preco,media,jogos,ultima,variacao,status,fora,ativo,scouts_total').eq('ativo', true).order('id'));
    S.A = Object.fromEntries(atl.map(a => [a.id, { ...a, preco: +a.preco, media: +a.media, variacao: +a.variacao, ultima: a.ultima == null ? null : +a.ultima }]));
    S.ids = atl.map(a => a.id);
    S.partidas = await tudo(() => sb.from('partidas').select('*').eq('temporada', S.est.temporada).order('rodada').order('inicio'));
    S.ult = S.est.status === 'fim' ? S.est.rodada : S.est.rodada - 1;
    S.scoutsUlt = {}; S.minhaEsc = null;
    if (S.ult >= 1) {
      const sc = await tudo(() => sb.from('scouts').select('atleta_id,scouts,pontos').eq('temporada', S.est.temporada).eq('rodada', S.ult));
      sc.forEach(x => S.scoutsUlt[x.atleta_id] = { s: x.scouts, p: +x.pontos });
      const me = await sb.from('escalacoes').select('*').eq('user_id', uid).eq('temporada', S.est.temporada).eq('rodada', S.ult).maybeSingle();
      S.minhaEsc = me.data;
    }
    if (!S.sujo) S.T = S.time ? normTime(S.time) : null;
    if (!S.ligaSel && S.ligas.length) S.ligaSel = S.ligas[0].id;
    calcProvaveis();
    S.carregadoEm = Date.now();
  } catch (err) { S.erro = erroMsg(err); }
  S.carregando = false; render();
  if (TAB === 'ligas') carregarRanking();
}
function normTime(t) {
  const f = FORM[t.esquema] ? t.esquema : '4-3-3'; const tit = vazio(f); const ok = id => id && S.A[id] ? id : null;
  for (const p of POS) tit[p] = tit[p].map((_, i) => ok(((t.titulares || {})[p] || [])[i]));
  const res = resVazio(); for (const p of BANCO) res[p] = ok((t.reservas || {})[p]);
  return { nome: t.nome, esquema: f, tit, res, cap: ok(t.capitao) };
}
function calcProvaveis() {
  S.prov = new Set();
  if (S.est.modo !== 'simulado') return;
  const need = { GOL: 1, LAT: 2, ZAG: 2, MEI: 3, ATA: 3 };
  const porClube = {}; S.ids.forEach(id => { const a = S.A[id]; if (a.pos !== 'TEC' && a.status === 'ok') (porClube[a.clube_id] = porClube[a.clube_id] || []).push(a); });
  for (const c in porClube) for (const p in need) porClube[c].filter(a => a.pos === p).sort((x, y) => y.nota - x.nota).slice(0, need[p]).forEach(a => S.prov.add(a.id));
}

// ---------------- Regras do time ----------------
const aberto = () => S.est && S.est.status === 'aberto' && (!S.est.fechamento || new Date(S.est.fechamento) > new Date());
const custo = T => r2(POS.reduce((s, p) => s + T.tit[p].reduce((q, id) => q + (id ? S.A[id].preco : 0), 0), 0));
const idsTime = T => POS.flatMap(p => T.tit[p]).filter(Boolean);
const pat = () => S.time ? +S.time.patrimonio : 100;
function problemas() {
  const T = S.T, o = []; const falt = POS.reduce((s, p) => s + T.tit[p].filter(x => !x).length, 0);
  if (falt) o.push(`Faltam ${falt} ${falt > 1 ? 'jogadores' : 'jogador'} para completar o time.`);
  if (custo(T) > pat() + 1e-9) o.push(`O time custa ${money(custo(T))}, acima do patrimônio de ${money(pat())}.`);
  return o;
}
function noTime(id) { const T = S.T; if (!T) return null; for (const p of POS) if (T.tit[p].includes(id)) return 'tit'; if (Object.values(T.res).includes(id)) return 'res'; return null; }
function minTit(pos) { const v = S.T.tit[pos].filter(Boolean).map(id => S.A[id].preco); return v.length ? Math.min(...v) : Infinity; }
function adv(cid) { const p = S.partidas.find(x => x.rodada === S.est.rodada && (x.casa === cid || x.fora === cid)); return p ? { o: p.casa === cid ? p.fora : p.casa, casa: p.casa === cid, p } : null; }
function mudou() { S.sujo = true; render(); }
function remover(id) { const T = S.T; for (const p of POS) { const i = T.tit[p].indexOf(id); if (i >= 0) T.tit[p][i] = null; } for (const p of BANCO) if (T.res[p] === id) T.res[p] = null; if (T.cap === id) T.cap = null; }
function escalar(id) {
  if (!aberto()) return toast('Mercado fechado: aguarde a próxima rodada');
  const T = S.T, a = S.A[id], pos = a.pos;
  if (noTime(id)) { remover(id); toast(a.nome + ' saiu do time'); return mudou(); }
  const alvo = F.alvo; F.alvo = null;
  if (alvo && alvo[0] === 'R') {
    if (alvo.slice(1) !== pos) return toast('Posição diferente da vaga');
    if (a.preco > minTit(pos)) return toast('O reserva precisa custar no máximo ' + money(minTit(pos)));
    T.res[pos] = id; toast(a.nome + ' foi para o banco'); S.sujo = true; return go('time');
  }
  if (alvo) { const [ap, ai] = alvo.split(':'); if (ap === pos) { T.tit[pos][+ai] = id; toast(a.nome + ' escalado'); S.sujo = true; return go('time'); } }
  const i = T.tit[pos].indexOf(null);
  if (i >= 0) { T.tit[pos][i] = id; toast(a.nome + ' escalado'); S.sujo = true; return alvo ? go('time') : render(); }
  if (pos !== 'TEC' && !T.res[pos] && a.preco <= minTit(pos)) { T.res[pos] = id; toast(a.nome + ' foi para o banco'); return mudou(); }
  toast(T.tit[pos].length ? `Vagas de ${POSN[pos].toLowerCase()} cheias: remova alguém antes` : `O esquema ${T.esquema} não usa ${POSN[pos].toLowerCase()}s`);
}
function projecao(id) {
  const a = S.A[id]; if (a.status !== 'ok') return -50; const d = adv(a.clube_id); if (!d) return -5;
  const fc = c => +(S.clubes[c] && S.clubes[c].forca) || 74;
  const dif = fc(a.clube_id) - fc(d.o) + (d.casa ? 1.5 : -1.5);
  if (a.pos === 'TEC') return 1.5 + dif * .35;
  const base = (a.nota - 62) * .28 + dif * .12;
  const prov = S.est.modo === 'simulado' ? (S.prov.has(id) ? 1 : .25) : 1;
  return (a.jogos ? a.media * .6 + base * .4 : base) * prov;
}
function montarAuto() {
  const f = S.T.esquema, need = { GOL: 1, ...FORM[f], TEC: 1 }, P = pat();
  const val = {}; S.ids.forEach(id => val[id] = projecao(id));
  const by = {}; POS.forEach(p => by[p] = S.ids.filter(id => S.A[id].pos === p).sort((a, b) => val[b] - val[a]));
  const pr = id => S.A[id].preco; const sl = []; const pegos = new Set();
  POS.forEach(p => { for (let i = 0; i < need[p]; i++) { const id = by[p].find(x => !pegos.has(x)); if (!id) continue; pegos.add(id); sl.push({ p, id }); } });
  let gasto = sl.reduce((s, x) => s + pr(x.id), 0);
  for (let it = 0; it < 300 && gasto > P + 1e-9; it++) { let b = null; sl.forEach(x => by[x.p].forEach(c => { if (pegos.has(c) || pr(c) >= pr(x.id)) return; const q = (val[x.id] - val[c]) / (pr(x.id) - pr(c)); if (!b || q < b.q) b = { x, c, q }; })); if (!b) break; pegos.delete(b.x.id); pegos.add(b.c); gasto += pr(b.c) - pr(b.x.id); b.x.id = b.c; }
  for (let it = 0; it < 80; it++) { let b = null; sl.forEach(x => by[x.p].forEach(c => { if (pegos.has(c) || val[c] <= val[x.id]) return; const dc = pr(c) - pr(x.id); if (gasto + dc > P + 1e-9) return; const g = val[c] - val[x.id]; if (!b || g > b.g) b = { x, c, g, dc }; })); if (!b) break; pegos.delete(b.x.id); pegos.add(b.c); gasto += b.dc; b.x.id = b.c; }
  const tit = vazio(f); const cont = {}; sl.forEach(x => { cont[x.p] = (cont[x.p] || 0); tit[x.p][cont[x.p]++] = x.id; });
  const res = resVazio(); BANCO.forEach(p => { const v = tit[p].filter(Boolean); if (!v.length) return; const lim = Math.min(...v.map(pr)); res[p] = by[p].find(id => !pegos.has(id) && pr(id) <= lim && val[id] > -10) || null; });
  const cap = sl.filter(x => x.p !== 'TEC').sort((a, b) => val[b.id] - val[a.id])[0];
  S.T.tit = tit; S.T.res = res; S.T.cap = cap ? cap.id : null;
}
async function salvar() {
  if (S.salvando) return; S.salvando = true; render();
  const T = S.T;
  const { data, error } = await sb.from('times').update({ nome: T.nome, esquema: T.esquema, titulares: T.tit, reservas: T.res, capitao: T.cap }).eq('user_id', S.sessao.user.id).select().single();
  S.salvando = false;
  if (error) { toast('Não salvou: ' + erroMsg(error)); render(); return; }
  S.time = data; S.sujo = false; S.T = normTime(data); toast('Escalação salva!'); render();
}

// ---------------- Telas ----------------
function header() {
  const logado = !!(S.sessao && S.est);
  $('#sub').textContent = logado ? (S.perfil && S.perfil.nome ? `Olá, ${S.perfil.nome}` : 'Fantasy do Brasileirão entre amigos') : 'Fantasy do Brasileirão entre amigos';
  if (!logado || !S.time) { $('#board').innerHTML = ''; $('#tabs').innerHTML = ''; return; }
  const e = S.est; let merc = e.status === 'fim' ? 'Fim' : aberto() ? 'Aberto' : 'Fechado';
  if (aberto() && e.fechamento) { const ms = new Date(e.fechamento) - new Date(); const h = Math.floor(ms / 36e5); merc = h >= 24 ? `Fecha ${Math.floor(h / 24)}d` : `Fecha ${h}h${String(Math.floor(ms / 6e4) % 60).padStart(2, '0')}`; }
  $('#board').innerHTML = [['Rodada', e.status === 'fim' ? 'Fim' : `${e.rodada}/38`], ['Mercado', merc], ['Patrimônio', money(S.time.patrimonio)], ['Pontos', fmt(+S.time.pontos_total)]]
    .map(([a, b]) => `<div class="cell"><span>${a}</span><b>${b}</b></div>`).join('');
  const tabs = S.perfil && S.perfil.is_admin ? [...TABS, ['admin', 'Admin']] : TABS;
  $('#tabs').innerHTML = tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === TAB ? 'on' : ''}">${l}</button>`).join('');
}
function vConfig() {
  return `<div class="card auth"><h2>Falta configurar</h2><p>O site ainda não sabe qual projeto do Supabase usar. No GitHub, abra <b>Settings → Secrets and variables → Actions → Variables</b> e crie <code>SUPABASE_URL</code> e <code>SUPABASE_ANON_KEY</code>. Depois rode o workflow <b>Publicar site</b> de novo.</p></div>`;
}
let authAba = 'entrar';
function vAuth() {
  if (S.recup) return `<div class="card auth"><h2>Nova senha</h2><form id="fNova"><label class="f" for="nsenha">Nova senha (mín. 6 caracteres)</label><input type="password" id="nsenha" minlength="6" required autocomplete="new-password"><p><button class="btn pri" type="submit">Salvar nova senha</button></p></form></div>`;
  const abas = [['entrar', 'Entrar'], ['criar', 'Criar conta'], ['esqueci', 'Esqueci a senha']];
  const form = {
    entrar: `<form id="fEntrar"><label class="f" for="email">E-mail</label><input type="email" id="email" required autocomplete="email"><label class="f" for="senha">Senha</label><input type="password" id="senha" required autocomplete="current-password"><p><button class="btn pri" type="submit" style="width:100%">Entrar</button></p></form>`,
    criar: `<form id="fCriar"><label class="f" for="cnome">Seu nome</label><input type="text" id="cnome" required maxlength="40" autocomplete="name"><label class="f" for="email">E-mail</label><input type="email" id="email" required autocomplete="email"><label class="f" for="senha">Senha (mín. 6 caracteres)</label><input type="password" id="senha" minlength="6" required autocomplete="new-password"><p><button class="btn pri" type="submit" style="width:100%">Criar minha conta</button></p></form>`,
    esqueci: `<form id="fEsqueci"><label class="f" for="email">E-mail da conta</label><input type="email" id="email" required autocomplete="email"><p><button class="btn pri" type="submit" style="width:100%">Enviar link para trocar a senha</button></p></form>`
  }[authAba];
  return `<div class="card auth"><h2>Bem-vindo à liga</h2><p class="mut">Cada amigo cria a própria conta com e-mail e senha. Depois é só montar o time e entrar na liga com o código de convite.</p>
  <div class="pills" style="margin:12px 0">${abas.map(([k, l]) => `<button data-auth="${k}" class="${k === authAba ? 'on' : ''}">${l}</button>`).join('')}</div>${form}</div>`;
}
function vCadastroTime() {
  return `<div class="card auth"><h2>Crie seu time</h2><p>Escolha o nome que vai aparecer no ranking das ligas. Você começa com <b>C$ 100</b> para escalar.</p>
  <form id="fTime"><label class="f" for="tnome">Nome do time</label><input type="text" id="tnome" maxlength="30" required placeholder="Ex.: Real Matismo FC"><p><button class="btn big" type="submit" style="width:100%">Criar meu time</button></p></form>
  <p class="mut">Conta: ${esc(S.sessao.user.email)} · <button class="btn link" id="sair">sair</button></p></div>`;
}
function chip(id, slot, banco) {
  if (!id) return `<button class="chip vaz" data-slot="${slot}"><span class="plus">+</span><small>${slot[0] === 'R' ? slot.slice(1) : slot.split(':')[0]}</small></button>`;
  const a = S.A[id];
  return `<button class="chip" data-slot="${slot}" aria-label="${esc(a.nome)}">${badge(a.clube_id)}${!banco && id === S.T.cap ? '<i class="cap">C</i>' : ''}${a.status !== 'ok' ? '<i class="warn">!</i>' : ''}<b>${esc(a.nome)}</b><small>${money(a.preco)}</small></button>`;
}
function stTag(id) {
  const a = S.A[id]; if (a.status === 'lesionado') return `<span class="tag les">Lesionado</span>`; if (a.status === 'suspenso') return '<span class="tag sus">Suspenso</span>';
  if (a.status === 'duvida') return '<span class="tag sus">Dúvida</span>';
  if (a.pos === 'TEC' || S.est.modo !== 'simulado') return '';
  return S.prov.has(id) ? '<span class="tag ok">Provável</span>' : '<span class="tag">Reserva</span>';
}
function vTime() {
  const T = S.T, t = T.tit, ab = aberto();
  const L = pos => t[pos].map((id, i) => chip(id, pos + ':' + i)).join('');
  const def = FORM[T.esquema].LAT ? chip(t.LAT[0], 'LAT:0') + L('ZAG') + chip(t.LAT[1], 'LAT:1') : L('ZAG');
  const pr = problemas(), c = custo(T);
  const jogos = S.partidas.filter(p => p.rodada === S.est.rodada);
  return `<div class="grid2"><div>
  ${!ab && S.est.status !== 'fim' ? `<div class="aviso">Mercado fechado: a rodada ${S.est.rodada} está em andamento. Dá para ver o time, mas mudanças só na próxima abertura.</div>` : ''}
  <div class="row" style="margin-bottom:10px"><h2 style="margin:0">${esc(T.nome)}</h2><span class="sp"></span>
   <label class="mut" for="form">Esquema</label><select id="form" ${ab ? '' : 'disabled'}>${Object.keys(FORM).map(f => `<option ${f === T.esquema ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
  <div class="pitch"><div class="line">${L('ATA')}</div><div class="line">${L('MEI')}</div><div class="line">${def}</div><div class="line">${L('GOL')}${chip(t.TEC[0], 'TEC:0')}</div>
   <div class="bench"><span>BANCO</span>${BANCO.map(p => chip(T.res[p], 'R' + p, true)).join('')}</div></div>
  <p class="mut">Toque numa vaga para escolher no mercado e num jogador para capitão, troca ou detalhes. O reserva entra se o titular da posição não jogar e precisa custar no máximo o mesmo que o titular mais barato.</p>
 </div><div>
  <div class="card"><h3>Rodada ${S.est.rodada}</h3>
   <div class="sum"><div><span>Custo do time</span><b>${money(c)}</b></div><div><span>Patrimônio</span><b>${money(pat())}</b></div><div><span>Sobra</span><b class="${pat() - c < 0 ? 'neg' : 'pos'}">${money(pat() - c)}</b></div></div>
   ${ab ? `<div class="row"><button class="btn" id="auto">Escalar automático</button><button class="btn" id="limpar">Limpar</button></div>` : ''}
   ${pr.length ? `<ul class="issues">${pr.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}${!T.cap && !pr.length ? '<p class="mut">Sem capitão: você perde o bônus de 1,5×.</p>' : ''}
   ${ab ? `<button class="btn big" id="salvar" style="width:100%;margin-top:12px" ${S.salvando || !S.sujo ? 'disabled' : ''}>${S.salvando ? 'Salvando…' : S.sujo ? 'Salvar escalação' : 'Escalação salva ✓'}</button>
   <p class="mut">${S.est.fechamento ? 'O mercado fecha em ' + new Date(S.est.fechamento).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + '.' : 'O administrador fecha o mercado antes da rodada.'} Time incompleto ou acima do patrimônio marca 0.</p>` : ''}
  </div>
  <div class="card"><h3>Jogos da rodada ${S.est.rodada}</h3>${jogos.length ? `<div class="games">${jogos.map(jogo).join('')}</div>` : '<p class="mut">A tabela de jogos aparece aqui quando o robô montar a rodada.</p>'}</div>
 </div></div>`;
}
function jogo(p) {
  const pl = p.gols_casa == null ? `x<small>${p.inicio ? new Date(p.inicio).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</small>` : `${p.gols_casa} × ${p.gols_fora}${p.status === 'andamento' ? '<small>ao vivo</small>' : ''}`;
  return `<div class="game"><span class="t">${badge(p.casa)}${esc(nomeClube(p.casa))}</span><span class="pl2">${pl}</span><span class="t r">${esc(nomeClube(p.fora))}${badge(p.fora)}</span></div>`;
}
function vMercado() {
  let L = S.ids.filter(id => { const a = S.A[id]; return (!F.pos || a.pos === F.pos) && (!F.clube || a.clube_id === F.clube) && (!F.q || slug(a.nome).includes(slug(F.q))); });
  const k = { media: id => -S.A[id].media, proj: id => -projecao(id), preco: id => -S.A[id].preco, barato: id => S.A[id].preco, ult: id => -(S.A[id].ultima ?? -99), var: id => -S.A[id].variacao, nome: id => S.A[id].nome }[F.ord];
  L.sort((a, b) => { const x = k(a), y = k(b); return typeof x === 'string' ? x.localeCompare(y) : x - y; });
  const tot = L.length; L = L.slice(0, F.lim); const c = custo(S.T);
  const clubes = Object.values(S.clubes).filter(x => x.ativo).sort((a, b) => a.nome.localeCompare(b.nome));
  return `${!aberto() ? '<div class="aviso">Mercado fechado: você pode consultar, mas não escalar.</div>' : ''}
  ${F.alvo ? `<div class="alvo">Escolhendo para: <b>${F.alvo[0] === 'R' ? 'banco · ' + POSN[F.alvo.slice(1)] : POSN[F.alvo.split(':')[0]]}</b><span class="sp"></span><button class="btn" id="semalvo">Cancelar</button></div>` : ''}
  <div class="card"><div class="filters"><div class="pills">${['', ...POS].map(p => `<button data-fpos="${p}" class="${F.pos === p ? 'on' : ''}">${p || 'Todos'}</button>`).join('')}</div></div>
  <div class="filters"><select id="fclube" aria-label="Clube"><option value="">Todos os clubes</option>${clubes.map(x => `<option value="${esc(x.id)}" ${F.clube === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
  <select id="ford" aria-label="Ordenar">${[['media', 'Maior média'], ['proj', 'Melhor projeção'], ['preco', 'Mais caros'], ['barato', 'Mais baratos'], ['ult', 'Última pontuação'], ['var', 'Mais valorizados'], ['nome', 'Nome']].map(([v, l]) => `<option value="${v}" ${F.ord === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <input type="text" id="fq" placeholder="Buscar jogador" value="${esc(F.q)}" aria-label="Buscar jogador"><span class="mut">Sobra: <b class="${pat() - c < 0 ? 'neg' : ''}">${money(pat() - c)}</b></span></div>
  ${L.map(id => { const a = S.A[id], d = adv(a.clube_id), nt = noTime(id); return `<div class="pl">${badge(a.clube_id)}<div><button class="nm" data-ver="${esc(id)}">${esc(a.nome)}</button>
   <div class="meta"><span>${a.pos}</span>${stTag(id)}${d ? `<span>${d.casa ? 'vs' : '@'} ${esc((S.clubes[d.o] || {}).sigla || d.o)}</span>` : ''}<span>Média ${fmt(a.media)}</span><span>Últ. ${fmt(a.ultima)}</span><span>${a.jogos} ${a.jogos === 1 ? 'jogo' : 'jogos'}</span></div></div>
   <div class="pr">${money(a.preco)}<small class="${a.variacao > 0 ? 'pos' : a.variacao < 0 ? 'neg' : 'mut'}">${a.variacao ? sgn(a.variacao) : '—'}</small></div>
   <button class="add ${nt ? 'in' : ''} ${nt === 'res' ? 'bn' : ''}" data-add="${esc(id)}" aria-label="${nt ? 'Remover' : 'Escalar'} ${esc(a.nome)}" ${aberto() ? '' : 'disabled'}>${nt ? '✓' : '+'}</button></div>`; }).join('') || '<p class="mut">Nenhum jogador com esses filtros.</p>'}
  ${tot > F.lim ? `<button class="btn" id="mais" style="margin-top:10px;width:100%">Mostrar mais (${tot - F.lim})</button>` : ''}</div>`;
}
function scChips(s) { return Object.keys(s || {}).filter(k => s[k]).map(k => { const r = S.regrasLista.find(x => x.chave === k); return `<span class="sc ${(S.regras[k] ?? 0) >= 0 ? 'p' : 'm'}" title="${esc(r ? r.nome : k)}">${esc(k)} ${s[k] > 1 ? s[k] : ''}</span>`; }).join(''); }
function linhasTime(det, scouts) {
  return `<table style="margin-top:10px"><thead><tr><th>Jogador</th><th>Scouts</th><th class="n">Pts</th></tr></thead><tbody>${det.map(d => {
    const id = d.sub || d.id; const a = S.A[id] || { nome: id, pos: '', clube_id: '' };
    return `<tr><td><div class="row" style="gap:6px;flex-wrap:nowrap">${badge(a.clube_id)}<span><b>${esc(a.nome)}</b>${d.cap ? ' <span class="tag" style="background:var(--acc);color:#111">C ×1,5</span>' : ''}<br><span class="mut">${a.pos}${d.sub ? ' · entrou no lugar de ' + esc((S.A[d.id] || {}).nome || d.id) : ''}${d.p == null ? ' · não jogou' : ''}</span></span></div></td>
    <td>${scouts[id] ? scChips(scouts[id].s || scouts[id]) : ''}</td><td class="n"><b class="${d.v < 0 ? 'neg' : ''}">${fmt(d.v)}</b></td></tr>`; }).join('')}</tbody></table>`;
}
function vRodada() {
  if (S.ult < 1) return `<div class="card"><h2>Nenhuma rodada pontuada ainda</h2><p>Monte e salve seu time em <b>Meu time</b>. Depois que a rodada ${S.est.rodada} terminar, aqui aparecem sua pontuação, os scouts de cada jogador, os placares e os destaques.</p></div>`;
  const e = S.minhaEsc; const jogos = S.partidas.filter(p => p.rodada === S.ult);
  const top = Object.keys(S.scoutsUlt).filter(id => S.A[id] && S.A[id].pos !== 'TEC').sort((a, b) => S.scoutsUlt[b].p - S.scoutsUlt[a].p).slice(0, 8);
  return `<div class="grid2"><div class="card"><div class="mut">Rodada ${S.ult} · seu time</div>
  ${e && e.pontos != null ? `<div class="score">${fmt(+e.pontos)}</div><div class="mut">Patrimônio <b class="${e.variacao >= 0 ? 'pos' : 'neg'}">${sgn(+e.variacao)}</b></div>
   ${e.invalida ? `<p class="err">Escalação inválida (${esc(e.invalida)}): o time marcou 0.</p>` : linhasTime(e.detalhe || [], S.scoutsUlt)}` : '<p>Você não tinha escalação salva nesta rodada.</p>'}</div>
  <div><div class="card"><h3>Placares</h3><div class="games">${jogos.map(jogo).join('')}</div></div>
  <div class="card"><h3>Destaques da rodada</h3><table><tbody>${top.map(id => `<tr><td><div class="row" style="gap:6px;flex-wrap:nowrap">${badge(S.A[id].clube_id)}<button class="nm" data-ver="${esc(id)}">${esc(S.A[id].nome)}</button><span class="mut">${S.A[id].pos}</span></div><div>${scChips(S.scoutsUlt[id].s)}</div></td><td class="n"><b>${fmt(S.scoutsUlt[id].p)}</b></td></tr>`).join('')}</tbody></table></div></div></div>`;
}
function vLigas() {
  const l = S.ligas.find(x => x.id === S.ligaSel);
  return `<div class="grid2"><div class="card"><div class="ligas"><div class="pills"><button data-liga="" class="${!S.ligaSel ? 'on' : ''}">Geral</button>${S.ligas.map(x => `<button data-liga="${esc(x.id)}" class="${S.ligaSel === x.id ? 'on' : ''}">${esc(x.nome)}</button>`).join('')}</div></div>
   <h2>${l ? esc(l.nome) : 'Ranking geral'}</h2>
   ${S.ranking == null ? '<p class="mut">Carregando ranking…</p>' : `<div class="scroll"><table><thead><tr><th>#</th><th>Time</th><th class="n">Última</th><th class="n">Patrimônio</th><th class="n">Total</th></tr></thead><tbody>
   ${S.ranking.map((r, i) => `<tr style="${r.user_id === S.sessao.user.id ? 'background:color-mix(in srgb,var(--acc) 25%,transparent)' : ''}"><td>${i + 1}</td><td><button class="nm" data-vtime="${esc(r.user_id)}">${esc(r.time_nome)}</button><br><span class="mut">${esc(r.cartoleiro || '')}</span></td><td class="n">${fmt(r.ultima == null ? null : +r.ultima)}</td><td class="n">${money(r.patrimonio)}</td><td class="n"><b>${fmt(+r.pontos_total)}</b></td></tr>`).join('') || '<tr><td colspan="5" class="mut">Ninguém por aqui ainda.</td></tr>'}</tbody></table></div>
   <p class="mut">Toque num time para ver a escalação dele na última rodada pontuada.</p>`}
   ${l ? `<div style="margin-top:14px"><span class="mut">Código de convite</span><br><span class="codigo">${esc(l.codigo)}</span> <button class="btn" id="copiar" data-cod="${esc(l.codigo)}">Copiar convite</button>
     ${l.dono === S.sessao.user.id ? '' : ' <button class="btn" id="sairliga">Sair da liga</button>'}</div>` : ''}</div>
  <div><div class="card"><h3>Criar liga</h3><form id="fLiga" class="row"><input type="text" id="lnome" maxlength="40" placeholder="Ex.: Liga da Firma" required aria-label="Nome da liga" style="flex:1"><button class="btn pri" type="submit">Criar</button></form><p class="mut">Você recebe um código de 6 letras para mandar para os amigos.</p></div>
   <div class="card"><h3>Entrar com código</h3><form id="fEntrarLiga" class="row"><input type="text" id="lcod" maxlength="6" placeholder="ABC123" required aria-label="Código da liga" style="flex:1;text-transform:uppercase"><button class="btn pri" type="submit">Entrar</button></form></div>
   <div class="card"><h3>Sua conta</h3><p>${esc(S.perfil ? S.perfil.nome : '')} · ${esc(S.sessao.user.email)}</p><form id="fRenomear" class="row"><input type="text" id="rnome" maxlength="30" value="${esc(S.T.nome)}" aria-label="Nome do time" style="flex:1"><button class="btn" type="submit">Renomear time</button></form><p><button class="btn" id="sair">Sair da conta</button></p></div></div></div>`;
}
function vTabela() {
  const T = {}; Object.values(S.clubes).filter(c => c.ativo).forEach(c => T[c.id] = { id: c.id, P: 0, J: 0, V: 0, E: 0, D: 0, GP: 0, GC: 0 });
  S.partidas.filter(p => p.status === 'encerrada' && T[p.casa] && T[p.fora]).forEach(p => { const H = T[p.casa], A = T[p.fora]; H.J++; A.J++; H.GP += p.gols_casa; H.GC += p.gols_fora; A.GP += p.gols_fora; A.GC += p.gols_casa; if (p.gols_casa > p.gols_fora) { H.V++; H.P += 3; A.D++; } else if (p.gols_casa < p.gols_fora) { A.V++; A.P += 3; H.D++; } else { H.E++; A.E++; H.P++; A.P++; } });
  const L = Object.values(T).sort((a, b) => b.P - a.P || b.V - a.V || (b.GP - b.GC) - (a.GP - a.GC) || b.GP - a.GP);
  return `<div class="card"><h2>Brasileirão ${S.est.temporada}${S.est.modo === 'simulado' ? ' (simulado)' : ''}</h2><p class="mut">Verde: Libertadores direta (G5) · azul: pré-Libertadores · vermelho: rebaixamento (Z4).</p><div class="scroll"><table><thead><tr><th>#</th><th>Clube</th><th class="n">P</th><th class="n">J</th><th class="n">V</th><th class="n">E</th><th class="n">D</th><th class="n">GP</th><th class="n">GC</th><th class="n">SG</th></tr></thead><tbody>
  ${L.map((t, i) => `<tr class="${i < 5 ? 'z1' : i < 6 ? 'z2' : i >= L.length - 4 ? 'z3' : ''}"><td>${i + 1}</td><td><div class="row" style="gap:6px;flex-wrap:nowrap">${badge(t.id)}${esc(nomeClube(t.id))}</div></td><td class="n"><b>${t.P}</b></td><td class="n">${t.J}</td><td class="n">${t.V}</td><td class="n">${t.E}</td><td class="n">${t.D}</td><td class="n">${t.GP}</td><td class="n">${t.GC}</td><td class="n">${t.GP - t.GC}</td></tr>`).join('')}</tbody></table></div></div>`;
}
function vRegras() {
  const g = { atk: 'Ataque', def: 'Defesa', tec: 'Técnico' };
  return `<div class="grid2"><div class="card"><h2>Pontuação por scout</h2>${Object.keys(g).map(gr => `<h3 style="margin-top:14px">${g[gr]}</h3><table><tbody>${S.regrasLista.filter(r => r.grupo === gr).map(r => `<tr><td><b>${esc(r.chave)}</b></td><td>${esc(r.nome)}</td><td class="n">${sgn(+r.pontos)}</td></tr>`).join('')}</tbody></table>`).join('')}</div>
  <div class="card"><h2>Como funciona</h2>
  <p><b>Escalação.</b> 11 jogadores num dos 7 esquemas, mais 1 técnico, dentro do seu patrimônio (começa em C$ 100). O capitão pontua 1,5×.</p>
  <p><b>Banco.</b> Um reserva por posição. Se um titular não entrar em campo, o reserva da posição entra no lugar dele (sem o bônus de capitão).</p>
  <p><b>Mercado.</b> ${S.est.modo === 'real' ? 'Fecha automaticamente no horário do primeiro jogo da rodada e reabre quando todos os jogos terminam e a rodada é pontuada.' : 'Na pré-temporada as rodadas são simuladas: o administrador fecha o mercado e roda a simulação.'} Com o mercado fechado, ninguém altera a escalação.</p>
  <p><b>Pontos.</b> ${S.est.modo === 'real' ? 'Vêm das estatísticas reais de cada jogo (gols, assistências, finalizações, defesas, faltas, cartões e mais).' : 'Vêm de jogos simulados a partir da força real de cada elenco.'} O técnico pontua pelo resultado do clube.</p>
  <p><b>Valorização.</b> Quem pontua acima do esperado para o preço valoriza; abaixo, desvaloriza. A variação dos seus titulares soma ao seu patrimônio.</p>
  <p><b>Desfalques.</b> Vermelho ou o 3º amarelo suspendem por 1 rodada.</p>
  <p><b>Ligas.</b> Seu time é um só e pontua em todas as ligas em que você estiver. Crie quantas quiser e convide pelo código.</p></div></div>`;
}
function vAdmin() {
  const e = S.est; const repo = C.GITHUB_REPO || '';
  const loc = e.fechamento ? new Date(new Date(e.fechamento).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
  return `<div class="grid2"><div class="card"><h2>Administração</h2>
  <p>Temporada <b>${e.temporada}</b> · rodada <b>${e.rodada}</b> · modo <b>${e.modo}</b> · mercado <b>${aberto() ? 'aberto' : e.status}</b></p>
  <h3 style="margin-top:14px">Mercado</h3><div class="row"><button class="btn" data-merc="aberto">Abrir mercado</button><button class="btn" data-merc="fechado">Fechar mercado agora</button></div>
  <label class="f" for="fech">Fechamento automático (horário de Brasília)</label><div class="row"><input type="datetime-local" id="fech" value="${loc}"><button class="btn" id="salvafech">Salvar horário</button><button class="btn" id="limpafech">Sem horário</button></div>
  <h3 style="margin-top:18px">Rodar a rodada</h3>
  <p>${e.modo === 'simulado' ? 'Na pré-temporada, a rodada é simulada pelo robô no GitHub. Abra o link, clique em <b>Run workflow</b>, escolha <b>simular</b> e confirme. Em 1 a 2 minutos a rodada aparece aqui.' : 'No modo real o robô roda sozinho de hora em hora: fecha o mercado no primeiro jogo e pontua quando a rodada termina.'}</p>
  ${repo ? `<p><a class="btn pri" href="https://github.com/${esc(repo)}/actions/workflows/robo.yml" target="_blank" rel="noopener">Abrir o robô no GitHub</a></p>` : ''}
  <p class="mut">Quando a ESPN publicar a tabela da temporada real, rode o robô com <b>reiniciar-real</b> para zerar os testes e passar para os jogos de verdade.</p></div>
  <div class="card"><h2>Pontuação</h2><p class="mut">Vale para as próximas rodadas.</p><table><tbody>${S.regrasLista.map(r => `<tr><td><b>${esc(r.chave)}</b></td><td>${esc(r.nome)}</td><td class="n"><input type="number" step="0.1" data-regra="${esc(r.chave)}" value="${+r.pontos}" style="width:86px;text-align:right" aria-label="${esc(r.nome)}"></td></tr>`).join('')}</tbody></table></div></div>`;
}
function render() {
  const a = document.activeElement; const aid = a && a.id && a.tagName === 'INPUT' && a.type === 'text' ? a.id : null; const keep = aid ? [a.value, a.selectionStart, a.selectionEnd] : null;
  header();
  let h;
  if (!sb) h = vConfig();
  else if (!S.sessao || S.recup) h = vAuth();
  else if (S.erro && !S.est) h = `<div class="card auth"><h2>Não deu para carregar</h2><p class="err">${esc(S.erro)}</p><p class="mut">Confira se o schema.sql e o seed.sql foram rodados no Supabase.</p><button class="btn pri" id="recarregar">Tentar de novo</button> <button class="btn" id="sair">Sair</button></div>`;
  else if (!S.est) h = '<div class="card"><p class="mut">Carregando a liga…</p></div>';
  else if (!S.time) h = vCadastroTime();
  else { if (TAB === 'admin' && !(S.perfil && S.perfil.is_admin)) TAB = 'time'; h = ({ time: vTime, mercado: vMercado, rodada: vRodada, ligas: vLigas, tabela: vTabela, regras: vRegras, admin: vAdmin }[TAB] || vTime)(); }
  $('#view').innerHTML = h;
  if (aid) { const n = document.getElementById(aid); if (n) { n.value = keep[0]; n.focus(); try { n.setSelectionRange(keep[1], keep[2]); } catch (e) {} } }
}
function go(t) { TAB = t; if (location.hash.slice(1) !== t) history.replaceState(null, '', '#' + t); render(); window.scrollTo({ top: 0 }); if (t === 'ligas') carregarRanking(); }

async function carregarRanking() {
  S.ranking = null; render();
  const { data, error } = await sb.rpc('ranking', { p_liga: S.ligaSel || null });
  if (error) { toast(erroMsg(error)); S.ranking = []; } else S.ranking = data;
  if (TAB === 'ligas') render();
}
function ver(id) {
  const a = S.A[id], d = adv(a.clube_id), nt = noTime(id), ls = S.scoutsUlt[id];
  modal(`<div class="row">${badge(a.clube_id)}<div><h3 style="margin:0">${esc(a.nome)}</h3><div class="mut">${POSN[a.pos]} · ${esc(nomeClube(a.clube_id))}</div></div><span class="sp"></span>${stTag(id)}</div>
  <div class="sum"><div><span>Preço</span><b>${money(a.preco)}</b></div><div><span>Média</span><b>${fmt(a.media)}</b></div><div><span>Jogos</span><b>${a.jogos}</b></div></div>
  ${d ? `<p class="mut">Próximo jogo: ${d.casa ? 'em casa contra' : 'fora contra'} <b>${esc(nomeClube(d.o))}</b></p>` : ''}
  ${ls ? `<p><b>Última rodada:</b> ${fmt(ls.p)} pts ${scChips(ls.s)}</p>` : ''}
  ${a.scouts_total && Object.keys(a.scouts_total).length ? `<p><b>Scouts na temporada:</b> ${scChips(a.scouts_total)}</p>` : ''}
  <div class="row" style="margin-top:12px">${nt === 'tit' && a.pos !== 'TEC' && aberto() ? `<button class="btn pri" data-cap="${esc(id)}">${S.T.cap === id ? 'Já é capitão' : 'Tornar capitão'}</button>` : ''}
  ${aberto() ? `<button class="btn" data-addm="${esc(id)}">${nt ? 'Remover do time' : 'Escalar'}</button>` : ''}${nt === 'tit' && aberto() ? `<button class="btn" data-troca="${esc(id)}">Trocar</button>` : ''}<span class="sp"></span><button class="btn" data-fecha>Fechar</button></div>`);
}
async function verTime(uid) {
  const nome = ((S.ranking || []).find(r => r.user_id === uid) || {}).time_nome || 'Time';
  const { data, error } = await sb.from('escalacoes').select('*').eq('user_id', uid).eq('temporada', S.est.temporada).not('pontos', 'is', null).order('rodada', { ascending: false }).limit(1);
  if (error) return toast(erroMsg(error));
  const e = data[0]; if (!e) return toast('Esse time ainda não tem rodada pontuada');
  let sc = S.scoutsUlt;
  if (e.rodada !== S.ult) { const r = await sb.from('scouts').select('atleta_id,scouts,pontos').eq('temporada', S.est.temporada).eq('rodada', e.rodada).limit(2000); sc = {}; (r.data || []).forEach(x => sc[x.atleta_id] = { s: x.scouts, p: +x.pontos }); }
  modal(`<h3>${esc(nome)} · rodada ${e.rodada}</h3><div class="score" style="font-size:56px">${fmt(+e.pontos)}</div>${e.invalida ? `<p class="err">Escalação inválida (${esc(e.invalida)}).</p>` : linhasTime(e.detalhe || [], sc)}<div class="row" style="margin-top:10px"><span class="sp"></span><button class="btn" data-fecha>Fechar</button></div>`);
}

// ---------------- Eventos ----------------
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target; const btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
  const v = id => (f.querySelector('#' + id) || {}).value?.trim() || '';
  try {
    if (f.id === 'fEntrar') { const { error } = await sb.auth.signInWithPassword({ email: v('email'), password: f.querySelector('#senha').value }); if (error) throw error; }
    else if (f.id === 'fCriar') {
      const { data, error } = await sb.auth.signUp({ email: v('email'), password: f.querySelector('#senha').value, options: { data: { nome: v('cnome') }, emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      if (!data.session) { modal('<h3>Confira seu e-mail</h3><p>Mandamos um link de confirmação. Depois de clicar nele, volte aqui e entre com seu e-mail e senha.</p><button class="btn pri" data-fecha>Ok</button>'); authAba = 'entrar'; render(); }
    }
    else if (f.id === 'fEsqueci') { const { error } = await sb.auth.resetPasswordForEmail(v('email'), { redirectTo: location.origin + location.pathname }); if (error) throw error; toast('Se o e-mail existir, o link para trocar a senha chega em instantes'); }
    else if (f.id === 'fNova') { const { error } = await sb.auth.updateUser({ password: f.querySelector('#nsenha').value }); if (error) throw error; S.recup = false; toast('Senha trocada!'); carregar(); }
    else if (f.id === 'fTime') {
      const nome = v('tnome'); const { data, error } = await sb.from('times').insert({ user_id: S.sessao.user.id, nome }).select().single();
      if (error) throw (error.code === '23505' ? new Error('Já existe um time com esse nome') : error);
      S.time = data; S.T = normTime(data); S.sujo = false; toast('Time criado! Agora é escalar.'); go('time');
    }
    else if (f.id === 'fLiga') { const { data, error } = await sb.from('ligas').insert({ nome: v('lnome') }).select().single(); if (error) throw error; S.ligas.push(data); S.ligaSel = data.id; toast('Liga criada! Mande o código ' + data.codigo + ' para os amigos.'); go('ligas'); }
    else if (f.id === 'fEntrarLiga') { const { data, error } = await sb.rpc('entrar_liga', { p_codigo: v('lcod') }); if (error) throw error; const l = await sb.from('ligas').select('*').order('criada'); S.ligas = l.data || []; S.ligaSel = data.id; toast('Você entrou na ' + data.nome); go('ligas'); }
    else if (f.id === 'fRenomear') { const nome = v('rnome'); const { data, error } = await sb.from('times').update({ nome }).eq('user_id', S.sessao.user.id).select().single(); if (error) throw (error.code === '23505' ? new Error('Já existe um time com esse nome') : error); S.time = data; S.T.nome = data.nome; toast('Nome salvo'); render(); carregarRanking(); }
  } catch (err) { toast(erroMsg(err)); }
  if (btn) btn.disabled = false;
});
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (e.target.id === 'ov') return fecha(); if (!b) return; const d = b.dataset;
  if (d.tab) { F.alvo = null; go(d.tab); }
  else if (d.auth) { authAba = d.auth; render(); }
  else if (d.slot) {
    const s = d.slot; const id = s[0] === 'R' ? S.T.res[s.slice(1)] : S.T.tit[s.split(':')[0]][+s.split(':')[1]];
    if (id) ver(id); else if (aberto()) { F.alvo = s; F.pos = s[0] === 'R' ? s.slice(1) : s.split(':')[0]; F.clube = ''; F.q = ''; go('mercado'); } else toast('Mercado fechado');
  }
  else if (d.fpos !== undefined) { F.pos = d.fpos; F.lim = 60; render(); }
  else if (d.add) escalar(d.add);
  else if (d.ver) ver(d.ver);
  else if (d.vtime) verTime(d.vtime);
  else if (d.cap) { S.T.cap = d.cap; fecha(); mudou(); toast(S.A[d.cap].nome + ' é o capitão'); }
  else if (d.addm) { fecha(); escalar(d.addm); }
  else if (d.troca) { const id = d.troca, p = S.A[id].pos; const i = S.T.tit[p].indexOf(id); remover(id); S.sujo = true; fecha(); F.alvo = p + ':' + i; F.pos = p; F.clube = ''; F.q = ''; go('mercado'); }
  else if (d.fecha !== undefined) fecha();
  else if (d.liga !== undefined) { S.ligaSel = d.liga; carregarRanking(); }
  else if (d.merc) { const { error } = await sb.from('estado').update({ status: d.merc }).eq('id', 1); if (error) return toast(erroMsg(error)); toast(d.merc === 'aberto' ? 'Mercado aberto' : 'Mercado fechado'); carregar(); }
  else if (b.id === 'salvafech') { const v = $('#fech').value; if (!v) return; const { error } = await sb.from('estado').update({ fechamento: new Date(v).toISOString() }).eq('id', 1); if (error) return toast(erroMsg(error)); toast('Horário salvo'); carregar(); }
  else if (b.id === 'limpafech') { const { error } = await sb.from('estado').update({ fechamento: null }).eq('id', 1); if (error) return toast(erroMsg(error)); carregar(); }
  else if (b.id === 'semalvo') { F.alvo = null; render(); }
  else if (b.id === 'mais') { F.lim += 60; render(); }
  else if (b.id === 'auto') { montarAuto(); mudou(); toast('Time montado pela projeção. Confira e salve.'); }
  else if (b.id === 'limpar') { S.T.tit = vazio(S.T.esquema); S.T.res = resVazio(); S.T.cap = null; mudou(); }
  else if (b.id === 'salvar') salvar();
  else if (b.id === 'recarregar') carregar();
  else if (b.id === 'copiar') { const txt = `Entra na minha liga do Craque da Rodada! Código: ${d.cod} · ${location.origin + location.pathname}`; try { await navigator.clipboard.writeText(txt); toast('Convite copiado'); } catch (err) { modal(`<h3>Convite</h3><p>${esc(txt)}</p><button class="btn" data-fecha>Fechar</button>`); } }
  else if (b.id === 'sairliga') { const { error } = await sb.from('liga_membros').delete().eq('liga_id', S.ligaSel).eq('user_id', S.sessao.user.id); if (error) return toast(erroMsg(error)); S.ligas = S.ligas.filter(x => x.id !== S.ligaSel); S.ligaSel = ''; toast('Você saiu da liga'); carregarRanking(); }
  else if (b.id === 'sair') { await sb.auth.signOut(); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'form') { const T = S.T, f = t.value, o = T.tit; T.esquema = f; T.tit = vazio(f); for (const p of POS) T.tit[p] = T.tit[p].map((_, i) => o[p][i] || null); if (T.cap && !idsTime(T).includes(T.cap)) T.cap = null; mudou(); }
  else if (t.id === 'fclube') { F.clube = t.value; F.lim = 60; render(); }
  else if (t.id === 'ford') { F.ord = t.value; render(); }
  else if (t.dataset.regra) { const v = parseFloat(t.value); if (isNaN(v)) return; const { error } = await sb.from('regras').update({ pontos: v }).eq('chave', t.dataset.regra); if (error) return toast(erroMsg(error)); S.regras[t.dataset.regra] = v; toast('Pontuação de ' + t.dataset.regra + ' atualizada'); }
});
document.addEventListener('input', e => { if (e.target.id === 'fq') { F.q = e.target.value; F.lim = 60; render(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') fecha(); });
window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (t && t !== TAB) go(t); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.sessao && Date.now() - S.carregadoEm > 60000) carregar(); });
window.addEventListener('beforeunload', e => { if (S.sujo) { e.preventDefault(); e.returnValue = ''; } });

// ---------------- Início ----------------
if (C.SUPABASE_URL && C.SUPABASE_ANON_KEY && !/COLE|SEU_/.test(C.SUPABASE_URL + C.SUPABASE_ANON_KEY) && window.supabase) {
  sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') S.recup = true;
    const antes = S.sessao && S.sessao.user.id; S.sessao = session;
    if (!session) { S.est = null; S.time = null; S.T = null; render(); return; }
    if (antes !== session.user.id || ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN') setTimeout(carregar, 0);
  });
}
render();
})();
