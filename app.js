(() => {
  'use strict';

  /* ========== Constantes ========== */
  const KEY = 'skate';
  const PACOTE = 4;
  const ICON = { ok: '✅', faltou: '❌', chuva: '☔', mudou: '📅' };
  const LABEL = { ok: 'Realizada', faltou: 'Não foi', chuva: 'Chuva', mudou: 'Mudou a data' };
  const SHORT = { ok: 'Fez a aula', faltou: 'Faltou', chuva: 'Chuva', mudou: 'Remarcou' };
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const MAX_REG = 8; // quantas aulas pendentes de registro aparecem de uma vez
  const CANC = { chuva: 1, mudou: 1, faltou: 1 };
  const FORMAS = ['Pix', 'Dinheiro', 'Cartão', 'Outro'];
  const MSG_COBRANCA = 'Oi {nome}! Fechamos mais 4 aulas de skate ({datas}). Pode me enviar o pagamento? 🛹';

  /* ========== Estado ========== */
  function carregar() {
    const base = { alunos: [], aulas: [], pag: {}, cancel: [], cfg: {} };
    try {
      const p = JSON.parse(localStorage.getItem(KEY));
      if (p && Array.isArray(p.alunos) && Array.isArray(p.aulas)) Object.assign(base, p);
    } catch { /* dados corrompidos: começa vazio */ }
    base.pag = base.pag || {};
    base.cancel = base.cancel || [];
    base.cfg = { antes: 60, faltaConta: true, pm: MSG_COBRANCA, forma: 'Pix', ...base.cfg };
    return base;
  }

  const S = carregar();
  const ui = { armed: null, editing: null, editPag: null, payConfirm: null, open: new Set(S.cfg.abertos || []), lastReg: null, scrolledFor: null, filtro: '', hist: false, lastSig: '' };
  const notified = new Set();

  /* ========== Utilidades ========== */
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => ymd(new Date());
  const nowT = () => { const n = new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; };
  const addDays = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return ymd(x); };
  const fd = (d) => d.split('-').reverse().join('/');
  const fd2 = (d) => fd(d).slice(0, 5);
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const cmpAula = (a, b) => (a.data + a.hora).localeCompare(b.data + b.hora);
  const fill = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const waLink = (tel, texto) => `https://wa.me/${tel}?text=${encodeURIComponent(texto)}`;
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
  function diaTxt(d) {
    const base = `${DIAS[new Date(`${d}T12:00:00`).getDay()]} ${fd2(d)}`, t = today();
    if (d === t) return `Hoje · ${base}`;
    if (d === addDays(t, 1)) return `Amanhã · ${base}`;
    if (d === addDays(t, -1)) return `Ontem · ${base}`;
    return base;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch { erro('Não foi possível salvar neste navegador.'); }
  }

  let erroTimer;
  function erro(m, ok = false) {
    const el = $('err');
    el.className = ok ? 'good' : '';
    el.textContent = m;
    clearTimeout(erroTimer);
    if (m) erroTimer = setTimeout(() => { el.textContent = ''; }, 5000);
  }

  function fone(v) {
    let t = v.replace(/\D/g, '').replace(/^0+/, '');
    if (t.length >= 10 && t.length <= 11) t = '55' + t;
    return t.length >= 12 && t.length <= 15 ? t : null;
  }

  /* ========== Alunos e aulas ========== */
  const aluno = (id) => S.alunos.find((a) => a.id === id);
  const aulaById = (id) => S.aulas.find((a) => a.id === id);
  const nome = (a) => (aluno(a.aluno) || { nome: '?' }).nome;
  const novas = (a) => a.exp !== (a.seq || 0);

  function msg(a) {
    const al = aluno(a.aluno) || { nome: '' };
    return fill(a.msg, { nome: al.nome, hora: a.hora, local: a.local || 'o local combinado', data: fd(a.data) });
  }

  function expire() {
    const d = today();
    let ch = false;
    S.aulas.forEach((a) => { if (a.status === 'agendada' && a.data < d) { a.status = 'expirada'; ch = true; } });
    if (ch) save();
  }

  function due() {
    const d = today(), t = nowT();
    return S.aulas.filter((a) => a.status === 'agendada' && !a.res && a.data === d && a.lembrete <= t && aluno(a.aluno));
  }

  // Aulas que já aconteceram (ou já começaram) e ainda não foram registradas
  function pendReg() {
    const d = today(), t = nowT();
    return S.aulas.filter((a) => !a.res && aluno(a.aluno) && (a.data < d || (a.data === d && a.hora <= t))).sort(cmpAula);
  }

  function listaFiltrada() {
    const d0 = today();
    return S.aulas.filter((a) => a.status === 'agendada' && !a.res && a.data >= d0 && aluno(a.aluno) && (!ui.filtro || a.aluno === ui.filtro));
  }

  function cancelsFiltrados() {
    const d0 = today();
    return S.cancel.filter((c) => c.data >= d0 && (!ui.filtro || c.aluno === ui.filtro));
  }

  function removeAulas(fn) {
    S.aulas = S.aulas.filter((a) => {
      if (!fn(a)) return true;
      if (a.exp !== undefined && a.data >= today()) {
        S.cancel.push({ id: a.id, aluno: a.aluno, nome: nome(a), data: a.data, hora: a.hora, seq: (a.seq || 0) + 1 });
      }
      return false;
    });
  }

  function addAluno() {
    const n = $('an').value.trim(), t = fone($('at').value);
    if (!n || !t) { erro('Informe o nome e o WhatsApp com DDD (ex.: 19999998888).'); return; }
    S.alunos.push({ id: uid(), nome: n, tel: t });
    $('an').value = ''; $('at').value = '';
    erro(''); save(); render();
  }

  function delAluno(id) {
    removeAulas((a) => a.aluno === id);
    S.alunos = S.alunos.filter((a) => a.id !== id);
    save(); render();
  }

  function addAula() {
    const al = $('ls').value, d = $('ld').value, h = $('lh').value, r = $('lr').value, m = $('lm').value.trim();
    if (!al) return erro('Cadastre um aluno primeiro.');
    if (!d || !h || !r) return erro('Preencha a data, a hora da aula e a hora do lembrete.');
    if (d < today()) return erro('Escolha uma data de hoje em diante.');
    if (!m) return erro('Escreva a mensagem do lembrete.');

    const dias = [...document.querySelectorAll('.dw:checked')].map((c) => +c.value);
    const datas = [];
    if (!dias.length) datas.push(d);
    else {
      let fim = $('lf').value || addDays(d, 84);
      const max = addDays(d, 365);
      if (fim < d) return erro('A data final precisa ser igual ou depois da data da aula.');
      if (fim > max) fim = max;
      for (let x = d; x <= fim; x = addDays(x, 1)) {
        if (dias.includes(new Date(`${x}T12:00:00`).getDay())) datas.push(x);
      }
      if (!datas.length) return erro('Nenhum dos dias escolhidos cai entre as datas.');
    }

    const local = $('ll').value.trim();
    let n = 0;
    datas.forEach((x, i) => {
      const dup = S.aulas.some((a) => a.aluno === al && a.data === x && a.hora === h && a.status === 'agendada');
      if (dup) return;
      S.aulas.push({ id: uid() + i, aluno: al, data: x, hora: h, local, lembrete: r, msg: m, status: 'agendada' });
      n++;
    });
    save(); render();
    erro(n ? `${n} ${n === 1 ? 'aula marcada.' : 'aulas marcadas.'}` : 'Essas aulas já estavam marcadas.', !!n);
  }

  function formEdit(a) {
    return `<div class="it ed"><div class="tx"><b>${esc(nome(a))}</b>
      <div class="row"><div><label for="ed-d">Data</label><input type="date" id="ed-d" value="${a.data}"></div>
      <div><label for="ed-h">Hora da aula</label><input type="time" id="ed-h" value="${a.hora}"></div></div>
      <div class="row"><div><label for="ed-l">Local</label><input id="ed-l" value="${esc(a.local || '')}"></div>
      <div><label for="ed-r">Lembrete às</label><input type="time" id="ed-r" value="${a.lembrete}"></div></div></div>
      <div class="btns"><button class="g x" data-act="cancE">Cancelar</button>
      <button class="ok x" data-act="saveE" data-id="${a.id}">Salvar</button></div></div>`;
  }

  function saveEdit(id) {
    const a = aulaById(id);
    if (!a) return;
    const d = $('ed-d').value, h = $('ed-h').value, r = $('ed-r').value, lc = $('ed-l').value.trim();
    if (!d || !h || !r) return erro('Preencha data, hora da aula e hora do lembrete.');
    const mudouData = d !== a.data;
    if (mudouData && d < today()) return erro('Escolha uma data de hoje em diante.');
    const tempo = mudouData || h !== a.hora || r !== a.lembrete;
    if (tempo || lc !== (a.local || '')) {
      if (mudouData) {
        const motivo = a.res === 'chuva' ? 'chuva' : a.res === 'mudou' ? 'mudou' : (a.rem ? a.rem.motivo : 'mudou');
        a.rem = { de: (a.rem && a.rem.de) || a.data, motivo };
        if (a.res === 'chuva' || a.res === 'mudou') delete a.res;
      }
      Object.assign(a, { data: d, hora: h, lembrete: r, local: lc, seq: (a.seq || 0) + 1 });
      if (tempo) { a.status = 'agendada'; notified.delete(a.id); }
    }
    ui.editing = null; save(); render(); erro('Aula atualizada.', true);
  }

  function setRes(id, v) {
    const a = aulaById(id);
    if (!a) return;
    const old = a.res, nv = old === v ? undefined : v;
    if ((old && CANC[old]) || (nv && CANC[nv])) {
      a.seq = (a.seq || 0) + 1;
      if (nv && CANC[nv] && a.exp !== undefined && a.data >= today()) {
        S.cancel.push({ id: a.id, aluno: a.aluno, nome: nome(a), data: a.data, hora: a.hora, seq: a.seq });
        a.exp = undefined;
      }
    }
    if (nv) a.res = nv; else delete a.res;
    ui.editing = (nv === 'chuva' || nv === 'mudou') ? id : null;
    save(); render();
  }

  function setStatus(id, st) {
    const a = aulaById(id);
    if (a) { a.status = st; save(); }
  }

  /* ========== Pagamentos (pacotes de 4 aulas) ========== */
  const stget = (k) => S.pag[k] || (S.pag[k] = {});

  function ciclos() {
    const out = [];
    S.alunos.forEach((al) => {
      const arr = S.aulas
        .filter((a) => a.aluno === al.id && (!a.res || a.res === 'ok' || (a.res === 'faltou' && S.cfg.faltaConta)))
        .sort(cmpAula);
      for (let k = 0; k * PACOTE < arr.length; k++) {
        const it = arr.slice(k * PACOTE, (k + 1) * PACOTE), key = `${al.id}_${k}`, st = S.pag[key] || {};
        const comp = it.length === PACOTE;
        out.push({ key, al, n: k + 1, it, comp, st, data: comp ? (st.data || it[PACOTE - 1].data) : null });
      }
    });
    return out;
  }

  // id da aula -> { n: nº do pacote, i: posição no pacote }
  function pacoteMap() {
    const m = {};
    ciclos().forEach((c) => c.it.forEach((a, i) => { m[a.id] = { n: c.n, i: i + 1 }; }));
    return m;
  }
  const aberto = (c) => c.comp && !c.st.pago && !c.st.cobrado && !c.st.skip;
  const pagDue = () => { const d = today(); return ciclos().filter((c) => aberto(c) && c.data <= d); };
  const pnovo = (c) => c.st.ev !== `${c.st.seq || 0}|${c.data}`;
  const pagCal = (onlyNew) => {
    const d = today();
    return ciclos().filter((c) => aberto(c) && c.data >= d && (!ui.filtro || c.al.id === ui.filtro) && (!onlyNew || pnovo(c)));
  };
  const aulasTxt = (c) => c.it.map((a) => fd2(a.data) + (a.res ? ` ${ICON[a.res]}` : '')).join(', ');

  function pmsg(c) {
    return fill(S.cfg.pm || '', { nome: c.al.nome, datas: c.it.map((a) => fd2(a.data)).join(', '), data: fd(c.data) });
  }
  const plink = (c) => waLink(c.al.tel, pmsg(c));

  function formPag(c) {
    return `<div class="it ed"><div class="tx"><b>${esc(c.al.nome)}</b> · Pacote ${c.n}
      <label for="ep-d">Data do pagamento</label><input type="date" id="ep-d" value="${c.data}"></div>
      <div class="btns"><button class="g x" data-act="cancP">Cancelar</button><button class="ok x" data-act="saveP" data-id="${c.key}">Salvar</button></div></div>`;
  }

  function savePag(key) {
    const d = $('ep-d').value;
    if (!d) return erro('Escolha a data do pagamento.');
    const s = stget(key);
    s.data = d; s.seq = (s.seq || 0) + 1;
    delete s.skip; delete s.cobrado;
    ui.editPag = null; save(); render(); erro('Data do pagamento atualizada.', true);
  }

  // Painel de confirmação: forma de pagamento + data do recebimento
  function formPagar(c) {
    const sel = S.cfg.forma || 'Pix', hoje = today();
    const chips = FORMAS.map((f) =>
      `<label class="chip"><input type="radio" name="pf" value="${f}"${f === sel ? ' checked' : ''}><span>${f}</span></label>`).join('');
    return `<div class="it ed" id="pagarForm"><div class="tx"><b>💰 ${esc(c.al.nome)}</b> · Pacote ${c.n}
      <small>Aulas: ${aulasTxt(c)}</small>
      <p class="note">Confirma que o pagamento deste pacote de ${PACOTE} aulas foi recebido?</p>
      <label>Forma de pagamento</label><div class="formas">${chips}</div>
      <label for="pg-d">Data do pagamento</label><input type="date" id="pg-d" value="${hoje}" max="${hoje}"></div>
      <div class="btns"><button class="g x" data-act="cancG">Cancelar</button>
      <button class="ok x" data-act="confG" data-id="${c.key}">Confirmar pagamento</button></div></div>`;
  }

  function confirmarPago(key) {
    const sel = document.querySelector('input[name="pf"]:checked');
    const forma = sel ? sel.value : 'Outro', d = $('pg-d').value || today();
    if (d > today()) return erro('A data do pagamento não pode ser no futuro.');
    const s = stget(key);
    Object.assign(s, { pago: true, pagoEm: d, forma });
    S.cfg.forma = forma;
    ui.payConfirm = null; save(); render();
    erro('Pagamento registrado.', true);
  }

  function desfazerPago(key) {
    const s = stget(key);
    delete s.pago; delete s.pagoEm; delete s.forma;
    save(); render();
  }

  /* ========== Confirmação em dois toques (Remover / Excluir / Desfazer) ========== */
  function confirmar(chave, fn) {
    if (ui.armed === chave) { ui.armed = null; fn(); return; }
    ui.armed = chave;
    render();
    setTimeout(() => { if (ui.armed === chave) { ui.armed = null; render(); } }, 3000);
  }
  const rotulo = (chave, normal, armado = 'Confirmar?') => (ui.armed === chave ? armado : normal);

  /* ========== Avisos (mensagem na tela + notificação do navegador) ========== */
  function notify(texto) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try { new Notification('Agenda Skate 🛹', { body: texto }); } catch { /* ignora */ }
  }

  function renderAviso(p, pd) {
    const itens = [
      ...p.map((a) => `aula de ${nome(a)} às ${a.hora}`),
      ...pd.map((c) => `cobrança de ${c.al.nome} (pacote ${c.n})`)
    ];
    const el = $('aviso');
    el.hidden = !itens.length;
    el.innerHTML = itens.length
      ? `<span>🔔 ${itens.length === 1 ? '1 aviso aguardando' : `${itens.length} avisos aguardando`} sua aprovação: ${esc(itens.join(' · '))}</span>` +
        '<button class="x" data-act="goPend">Ver</button>'
      : '';
  }

  /* ========== Exportação .ics ========== */
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  function fold(line) {
    const enc = new TextEncoder();
    let out = '', cur = '', len = 0;
    for (const ch of line) {
      const n = enc.encode(ch).length;
      if (len + n > 73) { out += `${cur}\r\n `; cur = ''; len = 1; }
      cur += ch; len += n;
    }
    return out + cur;
  }

  function icsLocal(d, h, add) {
    const x = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), +h.slice(0, 2), +h.slice(3, 5) + add);
    return `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`;
  }

  function vevAula(a, stamp) {
    const al = aluno(a.aluno), url = waLink(al.tel, msg(a)), diff = mins(a.hora) - mins(a.lembrete);
    const L = ['BEGIN:VEVENT', `UID:${a.id}@agenda-skate`, `DTSTAMP:${stamp}`, `SEQUENCE:${a.seq || 0}`, 'STATUS:CONFIRMED',
      `DTSTART:${icsLocal(a.data, a.hora, 0)}`, `DTEND:${icsLocal(a.data, a.hora, 60)}`,
      `SUMMARY:${icsText(`Aula de skate - ${al.nome}`)}`,
      `LOCATION:${icsText(a.local || '')}`,
      `DESCRIPTION:${icsText(`Toque no link para enviar o lembrete pelo WhatsApp:\n${url}\n\nMensagem: ${msg(a)}`)}`,
      `URL:${url}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(`Aprovar e enviar lembrete para ${al.nome}`)}`,
      `TRIGGER:${diff > 0 ? `-PT${diff}M` : 'PT0S'}`, 'END:VALARM'];
    if (S.cfg.antes && S.cfg.antes !== diff) {
      const quando = S.cfg.antes >= 60 ? `${S.cfg.antes / 60} h` : `${S.cfg.antes} min`;
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(`Aula de ${al.nome} em ${quando}`)}`,
        `TRIGGER:-PT${S.cfg.antes}M`, 'END:VALARM');
    }
    L.push('END:VEVENT');
    return L;
  }

  const vevCancel = (c, stamp) => ['BEGIN:VEVENT', `UID:${c.id}@agenda-skate`, `DTSTAMP:${stamp}`, `SEQUENCE:${c.seq}`, 'STATUS:CANCELLED',
    `DTSTART:${icsLocal(c.data, c.hora, 0)}`, `DTEND:${icsLocal(c.data, c.hora, 60)}`,
    `SUMMARY:${icsText(`Aula de skate - ${c.nome}`)}`, 'END:VEVENT'];

  function vevPag(c, stamp) {
    const url = plink(c);
    return ['BEGIN:VEVENT', `UID:pay-${c.key}@agenda-skate`, `DTSTAMP:${stamp}`, `SEQUENCE:${c.st.seq || 0}`,
      `DTSTART;VALUE=DATE:${c.data.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(c.data, 1).replace(/-/g, '')}`,
      `SUMMARY:${icsText(`💰 Cobrar pagamento - ${c.al.nome}`)}`,
      `DESCRIPTION:${icsText(`Fechou ${PACOTE} aulas. Toque no link para cobrar pelo WhatsApp:\n${url}`)}`,
      `URL:${url}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(`Aprovar cobrança de ${c.al.nome}`)}`, 'TRIGGER:PT8H', 'END:VALARM', 'END:VEVENT'];
  }

  function exportIcs(onlyNew) {
    const l = listaFiltrada().filter((a) => !onlyNew || novas(a)), cs = cancelsFiltrados(), pc = pagCal(onlyNew);
    if (!l.length && !cs.length && !pc.length) {
      return erro(onlyNew ? 'Nada novo ou alterado para exportar.' : 'Não há aulas futuras para exportar.');
    }
    const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Agenda Skate//PT', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Aulas de Skate'];
    l.forEach((a) => L.push(...vevAula(a, stamp)));
    cs.forEach((c) => L.push(...vevCancel(c, stamp)));
    pc.forEach((c) => L.push(...vevPag(c, stamp)));
    L.push('END:VCALENDAR');

    const blob = new Blob([`${L.map(fold).join('\r\n')}\r\n`], { type: 'text/calendar;charset=utf-8' });
    const u = URL.createObjectURL(blob), lnk = document.createElement('a');
    lnk.href = u; lnk.download = 'aulas-skate.ics';
    document.body.appendChild(lnk); lnk.click(); lnk.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);

    l.forEach((a) => { a.exp = a.seq || 0; });
    pc.forEach((c) => { const s = stget(c.key); s.ev = `${s.seq || 0}|${c.data}`; });
    S.cancel = S.cancel.filter((c) => !cs.includes(c));
    save(); render();
    erro(`${l.length} aula(s), ${pc.length} pagamento(s) e ${cs.length} cancelamento(s) no arquivo.`, true);
  }

  /* ========== Renderização ========== */
  const optAlunos = () => S.alunos.map((a) => `<option value="${a.id}">${esc(a.nome)}</option>`).join('');

  function renderAlunos() {
    const cur = $('ls').value;
    $('ls').innerHTML = optAlunos();
    if (cur && aluno(cur)) $('ls').value = cur;
    $('alunos').innerHTML = S.alunos.map((a) =>
      `<div class="it"><div class="tx">${esc(a.nome)}<small>+${a.tel}</small></div>
       <div class="btns"><button class="g x" data-act="delA" data-id="${a.id}">${rotulo(`delA:${a.id}`, 'Remover')}</button></div></div>`
    ).join('') || '<div class="vazio">Nenhum aluno ainda.</div>';
  }

  function renderPend(p, pd) {
    $('pendCard').hidden = !(p.length || pd.length);
    const aulas = p.map((a) => {
      const al = aluno(a.aluno);
      return `<div class="it col"><div class="tx"><b>${esc(al.nome)}</b> · aula às ${a.hora}<small>${esc(msg(a))}</small></div>
        <div class="btns"><a class="btn ok x" data-act="send" data-id="${a.id}" href="${waLink(al.tel, msg(a))}" target="_blank" rel="noopener">Aprovar e enviar</a>
        <button class="g x" data-act="skip" data-id="${a.id}">Pular</button></div></div>`;
    });
    const pags = pd.map((c) => ui.payConfirm === c.key ? formPagar(c) :
      `<div class="it col"><div class="tx"><b>💰 ${esc(c.al.nome)}</b> · pagamento do pacote ${c.n}<small>${esc(pmsg(c))}</small></div>
        <div class="btns"><a class="btn ok x" data-act="cobrar" data-id="${c.key}" href="${plink(c)}" target="_blank" rel="noopener">Aprovar e cobrar</a>
        <button class="g x" data-act="pagar" data-id="${c.key}">Já pago</button>
        <button class="g x" data-act="paySkip" data-id="${c.key}">Pular</button></div></div>`);
    $('pend').innerHTML = aulas.concat(pags).join('');
  }

  const pacTxt = (pm, a) => (pm[a.id] ? `pacote ${pm[a.id].n} · aula ${pm[a.id].i}/${PACOTE}` : '');

  function badge(a) {
    if (a.res) return `<span class="tag${a.res === 'ok' ? ' s' : a.res === 'faltou' ? ' m' : ''}">${ICON[a.res]} ${LABEL[a.res]}</span>`;
    if (a.status === 'expirada') return '<span class="tag m">sem registro</span>';
    if (a.status === 'enviada') return '<span class="tag s">lembrete enviado</span>';
    return `<span class="tag">${a.status}</span>`;
  }

  function renderReg() {
    const pr = pendReg(), pm = pacoteMap();
    const la = ui.lastReg && aulaById(ui.lastReg.id);
    if (!la || la.res !== ui.lastReg.v) ui.lastReg = null;
    $('regCard').hidden = !(pr.length || ui.lastReg);
    const undo = ui.lastReg
      ? `<div class="desfaz"><span>${ICON[ui.lastReg.v]} ${esc(nome(la))} · ${fd2(la.data)} registrada: ${LABEL[ui.lastReg.v]}</span>
         <button class="g x" data-act="regUndo">Desfazer</button></div>` : '';
    const itens = pr.slice(0, MAX_REG).map((a) => {
      const info = [a.local, pacTxt(pm, a)].filter(Boolean).map(esc).join(' · ');
      const bt = ['ok', 'faltou', 'chuva', 'mudou'].map((v) =>
        `<button class="${v === 'ok' ? 'ok' : 'g'}" data-act="reg" data-id="${a.id}" data-v="${v}">${ICON[v]} ${SHORT[v]}</button>`).join('');
      return `<div class="it st"><div class="tx"><b>${esc(nome(a))}</b> · ${diaTxt(a.data)} às ${a.hora}${info ? `<small>${info}</small>` : ''}</div>
        <div class="reg">${bt}</div></div>`;
    }).join('');
    const mais = pr.length > MAX_REG ? `<p class="note">E mais ${pr.length - MAX_REG} aula(s) pendentes de registro.</p>` : '';
    $('reg').innerHTML = undo + itens + mais;
  }

  /* ---- Grupos recolhíveis (um por aluno) ---- */
  const salvarAbertos = () => { S.cfg.abertos = [...ui.open]; save(); };

  function grupo(k, titulo, resumo, corpo, forcar) {
    const op = forcar || ui.open.has(k);
    return `<div class="grp${op ? ' open' : ''}"><button class="grp-h" data-act="tog" data-id="${k}" aria-expanded="${op}">
      <span class="seta" aria-hidden="true">${op ? '▾' : '▸'}</span><span class="grp-t"><b>${esc(titulo)}</b>${resumo}</span></button>
      ${op ? `<div class="grp-b">${corpo}</div>` : ''}</div>`;
  }

  const barraTodos = (tipo, n) => (n > 1
    ? `<div class="grp-bar"><button class="g x" data-act="todos" data-id="${tipo}" data-v="1">Expandir todos</button>
       <button class="g x" data-act="todos" data-id="${tipo}" data-v="0">Recolher todos</button></div>` : '');

  function itemAula(a, pm) {
    const mk = a.status === 'agendada' && !a.res && novas(a) ? `<span class="tag m">${a.exp === undefined ? 'novo' : 'alterado'}</span>` : '';
    const rem = a.rem ? `${a.rem.motivo === 'chuva' ? '☔' : '📅'} remarcada de ${fd(a.rem.de)}` : '';
    const info = [a.local ? esc(a.local) : '', `lembrete ${a.lembrete}`, pacTxt(pm, a), rem].filter(Boolean).join(' · ');
    const rb = Object.keys(ICON).map((v) =>
      `<button class="g${a.res === v ? ' on' : ''}" data-act="res" data-id="${a.id}" data-v="${v}" aria-label="${LABEL[v]}" aria-pressed="${a.res === v}" title="${LABEL[v]}">${ICON[v]} ${SHORT[v]}</button>`).join('');
    return `<div class="it aula"><div class="hora">${a.hora}</div>
      <div class="tx">${badge(a)} ${mk}<small>${info}</small><div class="res">${rb}</div></div>
      <div class="btns"><button class="g x" data-act="edit" data-id="${a.id}" aria-label="Editar aula">✎</button>
      <button class="g x" data-act="delL" data-id="${a.id}" aria-label="Excluir aula">${rotulo(`delL:${a.id}`, '✕', 'Excluir?')}</button></div></div>`;
  }

  function renderAulas() {
    const d = today(), pm = pacoteMap(), pr = pendReg();
    const grupos = S.alunos.filter((al) => !ui.filtro || al.id === ui.filtro).map((al) => {
      const todas = S.aulas.filter((a) => a.aluno === al.id);
      const vis = todas.filter((a) => ui.hist || a.data >= d || !a.res || a.res === 'chuva' || a.res === 'mudou').sort(cmpAula);
      const c = { ok: 0, faltou: 0, chuva: 0, mudou: 0 };
      let vir = 0;
      todas.forEach((a) => { if (a.res) c[a.res]++; else if (a.data >= d) vir++; });
      const sem = pr.filter((a) => a.aluno === al.id).length;
      const resumo = `<span class="resumo"><span title="Realizadas">✅ ${c.ok}</span><span title="Faltas">❌ ${c.faltou}</span>
        <span title="Chuva">☔ ${c.chuva}</span><span title="Data alterada">📅 ${c.mudou}</span><span title="Aulas a vir">🗓 ${vir} a vir</span>
        ${sem ? `<span class="tag m">${sem} sem registro</span>` : ''}</span>`;
      let dia = '';
      const corpo = vis.map((a) => {
        const cab = a.data !== dia ? `<div class="dia${a.data === d ? ' hoje' : ''}">${diaTxt(a.data)}</div>` : '';
        dia = a.data;
        return cab + (ui.editing === a.id ? formEdit(a) : itemAula(a, pm));
      }).join('') || '<div class="vazio">Nenhuma aula para mostrar.</div>';
      return grupo(`a:${al.id}`, al.nome, resumo, corpo, todas.some((a) => a.id === ui.editing));
    });
    $('aulas').innerHTML = grupos.length ? barraTodos('a', grupos.length) + grupos.join('') : '<div class="vazio">Nenhum aluno ainda.</div>';
  }

  function estadoPag(c, hoje) {
    const s = c.st;
    if (s.pago) return ['✅ pago', 's'];
    if (s.cobrado) return ['💬 cobrado', ''];
    if (!c.comp) return [`${c.it.length}/${PACOTE} aulas`, ''];
    if (s.skip) return ['dispensado', ''];
    return c.data <= hoje ? ['⏰ vencido', 'm'] : ['pendente', ''];
  }

  function itemPag(c, hoje, formNoAviso) {
    if (ui.editPag === c.key) return formPag(c);
    if (ui.payConfirm === c.key && !formNoAviso) return formPagar(c);
    const s = c.st, [txt, cls] = estadoPag(c, hoje);
    const quando = s.pago
      ? `Pago em ${fd(s.pagoEm || c.data)}${s.forma ? ` via ${esc(s.forma)}` : ''}`
      : c.comp ? `Pagamento em ${fd(c.data)}` : 'Pagamento definido na 4ª aula';
    const acoes = !c.comp ? '' :
      `<div class="btns"><button class="g x" data-act="editP" data-id="${c.key}" aria-label="Editar data do pagamento">✎</button>` +
      (s.pago ? '' : `<a class="btn x" data-act="cobrar" data-id="${c.key}" href="${plink(c)}" target="_blank" rel="noopener" aria-label="Cobrar no WhatsApp">💬</a>`) +
      (s.pago
        ? `<button class="g x" data-act="desfazer" data-id="${c.key}">${rotulo(`desfazer:${c.key}`, 'Desfazer')}</button>`
        : `<button class="g x" data-act="pagar" data-id="${c.key}">💰 Pago</button>`) + '</div>';
    return `<div class="it"><div class="tx"><b>Pacote ${c.n}</b> <span class="tag ${cls}">${txt}</span>
      <small>${quando} · aulas: ${aulasTxt(c)}</small></div>${acoes}</div>`;
  }

  function renderPags() {
    const hoje = today();
    const todos = ciclos().filter((c) => !ui.filtro || c.al.id === ui.filtro);
    const formNoAviso = pagDue().some((c) => c.key === ui.payConfirm);
    const grupos = S.alunos.map((al) => {
      const cs = todos.filter((c) => c.al.id === al.id).sort((a, b) => (a.data || '9999').localeCompare(b.data || '9999'));
      if (!cs.length) return '';
      let pagos = 0, venc = 0, receber = 0;
      cs.forEach((c) => {
        if (!c.comp || c.st.skip) return;
        if (c.st.pago) pagos++;
        else if (!c.st.cobrado && c.data <= hoje) venc++;
        else receber++;
      });
      const resumo = `<span class="resumo"><span>✅ ${pagos} ${pagos === 1 ? 'pago' : 'pagos'}</span><span>🗓 ${receber} a receber</span>
        ${venc ? `<span class="tag m">⏰ ${venc} ${venc === 1 ? 'vencido' : 'vencidos'}</span>` : ''}</span>`;
      const forcar = cs.some((c) => c.key === ui.editPag || (c.key === ui.payConfirm && !formNoAviso));
      return grupo(`p:${al.id}`, al.nome, resumo, cs.map((c) => itemPag(c, hoje, formNoAviso)).join(''), forcar);
    }).filter(Boolean);
    $('pags').innerHTML = grupos.length ? barraTodos('p', grupos.length) + grupos.join('')
      : '<div class="vazio">Os pacotes aparecem quando houver aulas marcadas.</div>';
  }

  const sig = () => `${today()}|${due().map((a) => a.id)}|${pagDue().map((c) => c.key)}|${pendReg().map((a) => a.id)}`;

  function render() {
    expire();
    const p = due(), pd = pagDue();

    renderAlunos();
    renderAviso(p, pd);
    renderPend(p, pd);

    if (ui.filtro && !aluno(ui.filtro)) ui.filtro = '';
    $('fa').innerHTML = `<option value="">Todos os alunos</option>${optAlunos()}`;
    $('fa').value = ui.filtro;
    $('hist').checked = ui.hist;
    $('antes').value = String(S.cfg.antes);
    $('fc').checked = !!S.cfg.faltaConta;
    if (document.activeElement !== $('pm')) $('pm').value = S.cfg.pm;

    renderReg();
    renderAulas();
    renderPags();

    $('icsNew').textContent = `📅 Exportar só novas/alteradas (${listaFiltrada().filter(novas).length + cancelsFiltrados().length + pagCal(true).length})`;
    const total = p.length + pd.length + pendReg().length;
    document.title = `${total ? `(${total}) ` : ''}Agenda Skate`;
    $('notif').hidden = !('Notification' in window) || Notification.permission !== 'default';
    ui.lastSig = sig();

    // ao abrir a edição de uma aula (ex.: depois de marcar chuva), leva a tela até o formulário
    if (ui.editing && ui.scrolledFor !== ui.editing) {
      ui.scrolledFor = ui.editing;
      const el = $('ed-d');
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    if (!ui.editing) ui.scrolledFor = null;

    p.forEach((a) => { if (!notified.has(a.id)) { notified.add(a.id); notify(`Aprove o lembrete da aula de ${nome(a)} às ${a.hora}`); } });
    pd.forEach((c) => { if (!notified.has(c.key)) { notified.add(c.key); notify(`Aprove a cobrança de ${c.al.nome} (pacote ${c.n})`); } });
  }

  function tick() {
    if (ui.editing || ui.editPag || ui.payConfirm) return; // não apaga formulário aberto
    expire();
    if (sig() !== ui.lastSig) render();
  }

  /* ========== Ações (delegação de eventos) ========== */
  const depois = () => setTimeout(render, 600); // dá tempo do link do WhatsApp abrir

  const ACOES = {
    addA: addAluno,
    addL: addAula,
    icsNew: () => exportIcs(true),
    icsAll: () => exportIcs(false),
    edit: (id) => { ui.editing = id; render(); },
    cancE: () => { ui.editing = null; render(); },
    saveE: saveEdit,
    res: setRes,
    tog: (k) => { if (ui.open.has(k)) ui.open.delete(k); else ui.open.add(k); salvarAbertos(); render(); },
    todos: (tipo, v) => {
      S.alunos.forEach((al) => ui.open[v === '1' ? 'add' : 'delete'](`${tipo}:${al.id}`));
      salvarAbertos(); render();
    },
    reg: (id, v) => { ui.lastReg = { id, v }; setRes(id, v); },
    regUndo: () => {
      const l = ui.lastReg, a = l && aulaById(l.id);
      ui.lastReg = null;
      if (a && a.res === l.v) setRes(l.id, l.v); else render();
    },
    editP: (id) => { ui.editPag = id; render(); },
    cancP: () => { ui.editPag = null; render(); },
    saveP: savePag,
    pagar: (id) => {
      ui.payConfirm = id; render();
      const f = $('pagarForm');
      if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    cancG: () => { ui.payConfirm = null; render(); },
    confG: confirmarPago,
    desfazer: (id) => confirmar(`desfazer:${id}`, () => desfazerPago(id)),
    paySkip: (id) => { stget(id).skip = true; save(); render(); },
    cobrar: (id) => { stget(id).cobrado = true; save(); depois(); },
    delA: (id) => confirmar(`delA:${id}`, () => delAluno(id)),
    delL: (id) => confirmar(`delL:${id}`, () => { removeAulas((a) => a.id === id); save(); render(); }),
    skip: (id) => { setStatus(id, 'dispensada'); render(); },
    send: (id) => { setStatus(id, 'enviada'); depois(); },
    goPend: () => $('pendCard').scrollIntoView({ behavior: 'smooth', block: 'start' }),
    notif: () => {
      try { Notification.requestPermission().then(render); } catch { render(); }
    }
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b) return;
    const fn = ACOES[b.dataset.act];
    if (fn) fn(b.dataset.id, b.dataset.v);
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'fa') {
      ui.filtro = t.value;
      if (t.value) { ui.open.add(`a:${t.value}`); ui.open.add(`p:${t.value}`); salvarAbertos(); }
      render();
    }
    else if (t.id === 'hist') { ui.hist = t.checked; render(); }
    else if (t.id === 'antes') {
      S.cfg.antes = +t.value;
      S.aulas.forEach((a) => { if (a.exp !== undefined) a.seq = (a.seq || 0) + 1; });
      save(); render();
    }
    else if (t.id === 'fc') { S.cfg.faltaConta = t.checked; save(); render(); }
    else if (t.id === 'pm') { S.cfg.pm = t.value; save(); }
  });

  /* ========== Início ========== */
  $('ld').value = today();
  render();
  setInterval(tick, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
})();
