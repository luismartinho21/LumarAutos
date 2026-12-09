(() => {
  'use strict';

  const DB_NAME = 'lumarautos_db';
  const DB_VERSION = 1;
  const STORE_NAME = 'state';
  const STATE_KEY = 'app_data';
  const LS_FALLBACK_KEY = 'lumarautos_fallback_v1';
  const THEME_KEY = 'lumarautos_theme';

  const CATEGORIES = {
    revisao: { label: 'Revisão', color: 'var(--cat-revisao)' },
    substituicao: { label: 'Substituição', color: 'var(--cat-substituicao)' },
    manutencao: { label: 'Manutenção', color: 'var(--cat-manutencao)' },
    ipo: { label: 'Inspeção (IPO)', color: 'var(--cat-ipo)' },
    iuc: { label: 'IUC', color: 'var(--cat-outro)' },
    seguro: { label: 'Seguro', color: 'var(--cat-manutencao)' },
    outro: { label: 'Outro', color: 'var(--cat-outro)' }
  };

  /* -------------------- IndexedDB + LocalStorage Adapter -------------------- */
  const Storage = {
    _dbPromise: null,
    open() {
      if (!('indexedDB' in window)) return Promise.resolve(null);
      if (this._dbPromise) return this._dbPromise;
      this._dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME);
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      return this._dbPromise;
    },
    async load() {
      const db = await this.open();
      if (db) {
        try {
          const val = await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
          });
          if (val) return val;
        } catch {
          // fallback below
        }
      }
      try {
        const raw = localStorage.getItem(LS_FALLBACK_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    async save(data) {
      const db = await this.open();
      if (db) {
        try {
          await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put(data, STATE_KEY);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          return;
        } catch {
          // fallback below
        }
      }
      try {
        localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(data));
      } catch {
        showToast('Armazenamento local cheio. Exporta um backup e remove fotos grandes.');
      }
    }
  };

  /* -------------------- Helpers -------------------- */
  const uid = () =>
    (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);

  const escapeHtml = (str = '') =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const normalizePlate = (str = '') => String(str).toUpperCase().replace(/[^A-Z0-9]/g, '');

  function formatPlatePT(raw = '') {
    const clean = normalizePlate(raw).slice(0, 6);
    if (clean.length <= 2) return clean;
    if (clean.length <= 4) return `${clean.slice(0, 2)}-${clean.slice(2)}`;
    return `${clean.slice(0, 2)}-${clean.slice(2, 4)}-${clean.slice(4)}`;
  }

  const todayISO = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const addMonthsISO = (isoDate, months) => {
    const d = isoDate ? new Date(`${isoDate}T12:00:00`) : new Date();
    d.setMonth(d.getMonth() + Number(months || 0));
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };

  const fmtDate = (iso) => {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    if (!y || !m || !d) return iso;
    return `${d}/${m}/${y}`;
  };

  const fmtKm = (val) => `${Number(val || 0).toLocaleString('pt-PT')} km`;

  const fmtEur = (val) =>
    Number(val || 0).toLocaleString('pt-PT', {
      style: 'currency',
      currency: 'EUR'
    });

  const daysUntil = (iso) => {
    if (!iso) return null;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [y, m, d] = iso.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    return Math.round((target - today) / 86400000);
  };

  function compressImage(file, maxWidth = 1280, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Falha ao ler imagem'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Imagem inválida'));
        img.onload = () => {
          const scale = Math.min(1, maxWidth / img.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve({
            name: file.name,
            dataUrl: canvas.toDataURL('image/jpeg', quality)
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* -------------------- Initial State (Peugeot 407 1.6 2006) -------------------- */
  function createInitialState() {
    const carId = 'car-peugeot-407';
    return {
      needsPlateSetup: true,
      activeCarId: carId,
      cars: [
        {
          id: carId,
          make: 'Peugeot',
          model: '407 1.6',
          plate: '00-AA-06',
          year: 2006,
          fuel: 'Gasóleo',
          km: 0,
          vin: '',
          specs: 'Óleo 5W-30 (PSA B71 2290) · Pneus 205/60 R16 · Pressão 2.3 bar'
        }
      ],
      records: [],
      reminders: [
        {
          id: uid(),
          carId,
          title: 'Próxima Revisão (Óleo e Filtros)',
          category: 'revisao',
          dueDate: null,
          dueKm: null,
          repeatMonths: 12,
          repeatKm: 15000,
          notes: 'Define a data ou os km da próxima revisão (ex.: a cada 15.000 km ou 12 meses).'
        },
        {
          id: uid(),
          carId,
          title: 'Inspeção Periódica (IPO)',
          category: 'ipo',
          dueDate: null,
          dueKm: null,
          repeatMonths: 12,
          repeatKm: null,
          notes: 'Clica em Editar para definir o mês da tua matrícula.'
        },
        {
          id: uid(),
          carId,
          title: 'Pagamento do IUC',
          category: 'iuc',
          dueDate: null,
          dueKm: null,
          repeatMonths: 12,
          repeatKm: null,
          notes: 'Portal das Finanças — definir mês limite.'
        },
        {
          id: uid(),
          carId,
          title: 'Kit Correia de Distribuição e Bomba de Água',
          category: 'substituicao',
          dueDate: null,
          dueKm: null,
          repeatMonths: 60,
          repeatKm: 120000,
          notes: 'Anotar km/data previstos ou clicar em "Já troquei" se já substituíste.'
        }
      ],
      anomalies: []
    };
  }

  const SEVERITIES = {
    critica: { label: 'Crítica', badgeClass: 'status-danger', rank: 3 },
    media: { label: 'Média', badgeClass: 'status-warn', rank: 2 },
    baixa: { label: 'Baixa', badgeClass: 'status-neutral', rank: 1 }
  };

  /* -------------------- App State -------------------- */
  let state = null;
  let currentTab = 'history';
  let filterCategory = 'all';
  let filterYear = 'all';
  let searchQuery = '';
  let filterAnomStatus = 'open';
  let anomSearchQuery = '';
  let draftPhotos = [];
  let draftAnomPhotos = [];
  let deferredInstallPrompt = null;

  /* -------------------- DOM References -------------------- */
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  /* -------------------- Toast -------------------- */
  let toastTimer = null;
  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  /* -------------------- Modals -------------------- */
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    const firstInput = el.querySelector('input:not([type="hidden"]), select, textarea');
    if (firstInput) setTimeout(() => firstInput.focus(), 40);
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  /* -------------------- Active Car & Derived Data -------------------- */
  function getActiveCar() {
    if (!state.cars.length) return null;
    let car = state.cars.find((c) => c.id === state.activeCarId);
    if (!car) {
      car = state.cars[0];
      state.activeCarId = car.id;
    }
    return car;
  }

  function getCarRecords(carId) {
    return state.records
      .filter((r) => r.carId === carId)
      .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.km || 0) - (a.km || 0));
  }

  function getCarReminders(carId) {
    return state.reminders.filter((r) => r.carId === carId);
  }

  function getCarAnomalies(carId) {
    const list = Array.isArray(state.anomalies) ? state.anomalies : [];
    return list
      .filter((a) => a.carId === carId)
      .sort((a, b) => {
        if ((a.status === 'resolved') !== (b.status === 'resolved')) {
          return a.status === 'resolved' ? 1 : -1;
        }
        const rankA = (SEVERITIES[a.severity] || SEVERITIES.media).rank;
        const rankB = (SEVERITIES[b.severity] || SEVERITIES.media).rank;
        return rankB - rankA || (b.date || '').localeCompare(a.date || '');
      });
  }

  function evaluateReminder(rem, currentKm) {
    const dLeft = daysUntil(rem.dueDate);
    const kmLeft = rem.dueKm ? Number(rem.dueKm) - Number(currentKm || 0) : null;

    if (dLeft === null && kmLeft === null) {
      return {
        severity: 0,
        statusLabel: 'A trocar / Definir',
        statusClass: 'status-neutral',
        deltaText: 'Sem data/km definidos (clica em Editar ou Já troquei)',
        urgencyScore: 50000
      };
    }

    let severity = 0; // 0 = ok, 1 = warn, 2 = danger
    if ((dLeft !== null && dLeft < 0) || (kmLeft !== null && kmLeft < 0)) {
      severity = 2;
    } else if ((dLeft !== null && dLeft <= 30) || (kmLeft !== null && kmLeft <= 1500)) {
      severity = 1;
    }

    const parts = [];
    if (dLeft !== null) {
      if (dLeft < 0) parts.push(`Atrasado ${Math.abs(dLeft)} dia${Math.abs(dLeft) === 1 ? '' : 's'}`);
      else if (dLeft === 0) parts.push('Vence hoje');
      else parts.push(`Faltam ${dLeft} dia${dLeft === 1 ? '' : 's'}`);
    }
    if (kmLeft !== null) {
      if (kmLeft < 0) parts.push(`Ultrapassado ${Math.abs(kmLeft).toLocaleString('pt-PT')} km`);
      else parts.push(`Faltam ${kmLeft.toLocaleString('pt-PT')} km`);
    }

    const statusLabel = severity === 2 ? 'Em atraso' : severity === 1 ? 'Em breve' : 'Em dia';
    const statusClass = severity === 2 ? 'status-danger' : severity === 1 ? 'status-warn' : 'status-ok';

    const dateScore = dLeft !== null ? dLeft : 99999;
    const kmScore = kmLeft !== null ? kmLeft / 50 : 99999;
    const urgencyScore = Math.min(dateScore, kmScore);

    return { severity, statusLabel, statusClass, deltaText: parts.join(' · '), urgencyScore };
  }

  /* -------------------- Persistence Wrapper -------------------- */
  async function persistAndRender() {
    await Storage.save(state);
    render();
  }

  /* -------------------- Rendering -------------------- */
  function render() {
    const car = getActiveCar();
    $('#setup-banner').hidden = !(state.needsPlateSetup && car);

    const vehicleBar = $('#vehicle-bar');
    const kpiGrid = $('.kpi-grid');
    if (!car) {
      vehicleBar.hidden = true;
      kpiGrid.hidden = true;
      $('#records-list').innerHTML = `
        <div class="empty-state">
          <h3>Insere uma matrícula acima para começar</h3>
          <p>Ou adiciona o teu primeiro carro para registares tudo o que já trocaste e o que tens de trocar.</p>
          <button type="button" class="btn btn-primary" id="btn-empty-add-car">+ Adicionar Carro por Matrícula</button>
        </div>
      `;
      const addBtn = $('#btn-empty-add-car');
      if (addBtn) addBtn.onclick = () => openCarModal();
      $('#reminders-list').innerHTML = '';
      $('#anomalies-list').innerHTML = '';
      $('#garage-list').innerHTML = '';
      updateReminderBadges(0);
      updateAnomalyBadges(0);
      return;
    }

    vehicleBar.hidden = false;
    kpiGrid.hidden = false;

    const switcher = $('#car-switcher');
    switcher.innerHTML = state.cars
      .map((c) => `<option value="${escapeHtml(c.id)}" ${c.id === car.id ? 'selected' : ''}>${escapeHtml(c.make)} ${escapeHtml(c.model)} (${escapeHtml(c.plate.toUpperCase())})</option>`)
      .join('');

    $('#active-plate').textContent = (car.plate || '--').toUpperCase();
    const metaItems = [
      car.year ? `${car.year}` : null,
      car.fuel || null,
      car.vin ? `VIN: ${car.vin}` : null
    ].filter(Boolean);
    $('#active-car-meta').innerHTML = metaItems.map((m) => `<span>${escapeHtml(m)}</span>`).join('<span>·</span>');
    $('#active-car-km').textContent = fmtKm(car.km);

    const records = getCarRecords(car.id);
    const reminders = getCarReminders(car.id).map((rem) => ({
      rem,
      eval: evaluateReminder(rem, car.km)
    }));
    reminders.sort((a, b) => b.eval.severity - a.eval.severity || a.eval.urgencyScore - b.eval.urgencyScore);

    const anomalies = getCarAnomalies(car.id);
    const openAnomCount = anomalies.filter((a) => a.status !== 'resolved').length;

    const urgentCount = reminders.filter((x) => x.eval.severity >= 1).length;
    updateReminderBadges(urgentCount);
    updateAnomalyBadges(openAnomCount);

    renderKPIs(records, reminders);
    renderHistory(records, car);
    renderReminders(reminders);
    renderAnomalies(anomalies);
    renderAnalytics(records);
    renderGarage(car.id);
  }

  function updateReminderBadges(count) {
    ['#badge-desktop-reminders', '#badge-mobile-reminders'].forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      el.hidden = count === 0;
      el.textContent = String(count);
    });
  }

  function updateAnomalyBadges(count) {
    ['#badge-desktop-anomalies', '#badge-mobile-anomalies'].forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      el.hidden = count === 0;
      el.textContent = String(count);
    });
  }

  function renderKPIs(records, evaluatedReminders) {
    const totalCost = records.reduce((sum, r) => sum + Number(r.cost || 0), 0);
    const currentYear = String(new Date().getFullYear());
    const yearCost = records
      .filter((r) => (r.date || '').startsWith(currentYear))
      .reduce((sum, r) => sum + Number(r.cost || 0), 0);

    const years = new Set(records.map((r) => (r.date || '').slice(0, 4)).filter(Boolean));
    const avgYear = years.size ? totalCost / years.size : 0;

    $('#kpi-total-cost').textContent = fmtEur(totalCost);
    $('#kpi-total-count').textContent = `${records.length} intervenç${records.length === 1 ? 'ão' : 'ões'}`;
    $('#kpi-year-cost').textContent = fmtEur(yearCost);
    $('#kpi-avg-cost').textContent = years.size ? `Média anual: ${fmtEur(avgYear)}` : 'Média anual: —';

    if (records.length) {
      $('#kpi-last-date').textContent = fmtDate(records[0].date);
      $('#kpi-last-title').textContent = records[0].title;
    } else {
      $('#kpi-last-date').textContent = '—';
      $('#kpi-last-title').textContent = 'Sem registos';
    }

    const scheduled = evaluatedReminders.filter((x) => x.rem.dueDate || x.rem.dueKm);
    if (scheduled.length) {
      const top = scheduled[0];
      $('#kpi-next-alert').textContent = top.rem.title;
      $('#kpi-next-alert').style.color =
        top.eval.severity === 2 ? 'var(--danger)' : top.eval.severity === 1 ? 'var(--warn)' : 'var(--ok)';
      $('#kpi-next-alert-sub').textContent = top.eval.deltaText;
    } else if (evaluatedReminders.length) {
      $('#kpi-next-alert').textContent = `${evaluatedReminders.length} por definir`;
      $('#kpi-next-alert').style.color = 'var(--text)';
      $('#kpi-next-alert-sub').textContent = 'Ver separador A Trocar & Alertas';
    } else {
      $('#kpi-next-alert').textContent = 'Tudo em dia';
      $('#kpi-next-alert').style.color = 'var(--ok)';
      $('#kpi-next-alert-sub').textContent = 'Sem alertas definidos';
    }
  }

  function renderHistory(records, car) {
    const years = Array.from(new Set(records.map((r) => (r.date || '').slice(0, 4)).filter(Boolean))).sort().reverse();
    const yearSel = $('#filter-year');
    const prevYear = filterYear;
    yearSel.innerHTML =
      '<option value="all">Todos os anos</option>' +
      years.map((y) => `<option value="${y}">${y}</option>`).join('');
    yearSel.value = years.includes(prevYear) ? prevYear : 'all';
    filterYear = yearSel.value;

    const q = searchQuery.trim().toLowerCase();
    const filtered = records.filter((r) => {
      if (filterCategory !== 'all' && r.category !== filterCategory) return false;
      if (filterYear !== 'all' && !(r.date || '').startsWith(filterYear)) return false;
      if (q) {
        const hay = `${r.title} ${r.workshop || ''} ${r.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const container = $('#records-list');
    if (!filtered.length) {
      if (records.length) {
        container.innerHTML = `
          <div class="empty-state">
            <h3>Nenhum registo corresponde aos filtros</h3>
            <p>Tenta limpar a pesquisa ou selecionar outra categoria.</p>
          </div>`;
        return;
      }

      container.innerHTML = `
        <div class="empty-state">
          <h3>Ainda sem intervenções para ${escapeHtml(car.make)} ${escapeHtml(car.model)} (${escapeHtml(car.plate.toUpperCase())})</h3>
          <p>Escolhe um atalho abaixo ou clica em <strong>+ Registar Intervenção</strong> para anotares o que já trocaste:</p>
          <div class="empty-quick-grid">
            <button type="button" class="quick-chip" data-quick-start="Revisão (óleo e filtros)" data-quick-cat="revisao">+ Óleo e filtros</button>
            <button type="button" class="quick-chip" data-quick-start="Substituição de pastilhas/discos de travão" data-quick-cat="substituicao">+ Travões</button>
            <button type="button" class="quick-chip" data-quick-start="Kit correia de distribuição e bomba de água" data-quick-cat="substituicao">+ Distribuição</button>
            <button type="button" class="quick-chip" data-quick-start="Troca de pneus" data-quick-cat="substituicao">+ Pneus</button>
            <button type="button" class="quick-chip" data-quick-start="Kit embraiagem e volante bimassa" data-quick-cat="substituicao">+ Embraiagem</button>
            <button type="button" class="quick-chip" data-quick-start="Filtro de partículas (FAP) / Aditivo" data-quick-cat="manutencao">+ FAP / Aditivo</button>
            <button type="button" class="quick-chip" data-quick-start="Inspeção Periódica (IPO)" data-quick-cat="ipo">+ Inspeção IPO</button>
            <button type="button" class="quick-chip" data-quick-start="Substituição de bateria" data-quick-cat="substituicao">+ Bateria</button>
          </div>
          <button type="button" class="btn btn-primary" id="btn-empty-new-record">+ Registar Primeira Intervenção</button>
        </div>
      `;
      const btn = $('#btn-empty-new-record');
      if (btn) btn.onclick = () => openRecordModal();
      return;
    }

    container.innerHTML = filtered
      .map((r) => {
        const cat = CATEGORIES[r.category] || CATEGORIES.outro;
        const photosHtml = (r.photos || []).length
          ? `<div class="record-attachments">
              ${r.photos
                .map(
                  (p, idx) => `
                  <button type="button" class="attach-thumb" data-lightbox-rec="${escapeHtml(r.id)}" data-lightbox-idx="${idx}" title="Ver anexo: ${escapeHtml(p.name || 'Fatura')}">
                    <img src="${p.dataUrl}" alt="Fatura anexada" loading="lazy" />
                  </button>`
                )
                .join('')}
            </div>`
          : '';

        return `
          <article class="record-card">
            <div class="record-date-col">
              <span class="record-date tabular">${fmtDate(r.date)}</span>
              <span class="record-km tabular">${fmtKm(r.km)}</span>
            </div>
            <div class="record-body">
              <div class="record-top">
                <span class="cat-tag">
                  <span class="cat-dot" style="background:${cat.color}"></span>
                  ${escapeHtml(cat.label)}
                </span>
                <h3 class="record-title">${escapeHtml(r.title)}</h3>
              </div>
              ${r.workshop ? `<div class="record-workshop">Oficina: ${escapeHtml(r.workshop)}</div>` : ''}
              ${r.notes ? `<p class="record-notes">${escapeHtml(r.notes)}</p>` : ''}
              ${photosHtml}
            </div>
            <div class="record-right">
              <span class="record-cost tabular">${Number(r.cost || 0) > 0 ? fmtEur(r.cost) : '—'}</span>
              <div class="record-actions">
                <button type="button" class="btn btn-ghost btn-sm" data-edit-rec="${escapeHtml(r.id)}">Editar</button>
                <button type="button" class="btn btn-ghost btn-sm" data-del-rec="${escapeHtml(r.id)}" style="color:var(--danger);">Apagar</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderReminders(evaluatedReminders) {
    const container = $('#reminders-list');
    if (!evaluatedReminders.length) {
      container.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <h3>Sem itens em "A Trocar &amp; Alertas"</h3>
          <p>Adiciona tudo o que tens de trocar no carro ou alertas de revisão, IPO, IUC, seguro e correia de distribuição.</p>
          <button type="button" class="btn btn-primary" id="btn-empty-new-rem">+ Adicionar Primeiro Item</button>
        </div>
      `;
      const btn = $('#btn-empty-new-rem');
      if (btn) btn.onclick = () => openReminderModal();
      return;
    }

    container.innerHTML = evaluatedReminders
      .map(({ rem, eval: ev }) => {
        const targets = [
          rem.dueDate ? `Data: ${fmtDate(rem.dueDate)}` : null,
          rem.dueKm ? `Aos ${fmtKm(rem.dueKm)}` : null
        ].filter(Boolean);

        return `
          <article class="reminder-card">
            <div>
              <div class="reminder-head">
                <div>
                  <h3 class="reminder-title">${escapeHtml(rem.title)}</h3>
                  <div class="reminder-target tabular">${targets.join(' · ') || 'Pendente (sem prazo fixo)'}</div>
                </div>
                <span class="status-badge ${ev.statusClass}">${ev.statusLabel}</span>
              </div>
              ${rem.notes ? `<p class="record-notes" style="margin-top:8px;">${escapeHtml(rem.notes)}</p>` : ''}
            </div>
            <div class="reminder-foot">
              <span class="reminder-delta tabular">${escapeHtml(ev.deltaText)}</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm btn-primary" data-complete-rem="${escapeHtml(rem.id)}">Já troquei</button>
                <button type="button" class="btn btn-sm btn-ghost" data-edit-rem="${escapeHtml(rem.id)}">Editar</button>
                <button type="button" class="btn btn-sm btn-ghost" data-del-rem="${escapeHtml(rem.id)}" style="color:var(--danger);">Apagar</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderAnomalies(anomalies) {
    const container = $('#anomalies-list');
    if (!container) return;

    const q = anomSearchQuery.trim().toLowerCase();
    const filtered = anomalies.filter((a) => {
      const isResolved = a.status === 'resolved';
      if (filterAnomStatus === 'open' && isResolved) return false;
      if (filterAnomStatus === 'resolved' && !isResolved) return false;
      if (q) {
        const hay = `${a.title} ${a.obdCode || ''} ${a.context || ''} ${a.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      const hasAny = anomalies.length > 0;
      container.innerHTML = `
        <div class="empty-state">
          <h3>${hasAny ? 'Nenhuma anomalia neste filtro' : 'Sem anomalias detetadas'}</h3>
          <p>${hasAny ? 'Experimenta mudar o filtro (Abertas / Resolvidas / Todas) ou limpar a pesquisa.' : 'Anota aqui qualquer barulho estranho, luz de aviso no quadrante, fuga ou erro OBD para não esqueceres na próxima ida à oficina.'}</p>
          <button type="button" class="btn btn-primary" id="btn-empty-new-anom">+ Registar Anomalia</button>
        </div>
      `;
      const btn = $('#btn-empty-new-anom');
      if (btn) btn.onclick = () => openAnomalyModal();
      return;
    }

    container.innerHTML = filtered
      .map((a) => {
        const sev = SEVERITIES[a.severity] || SEVERITIES.media;
        const isResolved = a.status === 'resolved';
        const photosHtml = (a.photos || []).length
          ? `<div class="record-attachments">
              ${a.photos
                .map(
                  (p, idx) => `
                  <button type="button" class="attach-thumb" data-lightbox-anom="${escapeHtml(a.id)}" data-lightbox-idx="${idx}" title="Ver foto">
                    <img src="${p.dataUrl}" alt="Foto da anomalia" loading="lazy" />
                  </button>`
                )
                .join('')}
            </div>`
          : '';

        return `
          <article class="anomaly-card ${isResolved ? 'resolved' : ''}">
            <div class="anomaly-head">
              <div style="min-width:0;flex:1;">
                <div class="anomaly-meta">
                  <span class="status-badge ${isResolved ? 'status-ok' : sev.badgeClass}">
                    ${isResolved ? 'Resolvida' : sev.label}
                  </span>
                  ${a.obdCode ? `<span class="obd-pill">OBD: ${escapeHtml(a.obdCode)}</span>` : ''}
                  <span class="record-km tabular">Detetada: ${fmtDate(a.date)}${Number(a.km) > 0 ? ` · ${fmtKm(a.km)}` : ''}</span>
                </div>
                <h3 class="record-title">${escapeHtml(a.title)}</h3>
                ${a.context ? `<div class="record-workshop">Quando acontece: ${escapeHtml(a.context)}</div>` : ''}
                ${a.notes ? `<p class="record-notes">${escapeHtml(a.notes)}</p>` : ''}
                ${isResolved && a.resolvedDate ? `<div class="record-workshop" style="color:var(--ok);margin-top:6px;">Resolvida em ${fmtDate(a.resolvedDate)}</div>` : ''}
                ${photosHtml}
              </div>
            </div>
            <div class="anomaly-foot">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${
                  isResolved
                    ? `<button type="button" class="btn btn-sm" data-reopen-anom="${escapeHtml(a.id)}">Reabrir</button>`
                    : `<button type="button" class="btn btn-sm btn-primary" data-resolve-rec-anom="${escapeHtml(a.id)}">Resolver no Histórico</button>
                       <button type="button" class="btn btn-sm" data-to-rem-anom="${escapeHtml(a.id)}">Passar p/ A Trocar</button>
                       <button type="button" class="btn btn-sm btn-ghost" data-quick-resolve-anom="${escapeHtml(a.id)}">Só marcar resolvida</button>`
                }
              </div>
              <div style="display:flex;gap:4px;">
                <button type="button" class="btn btn-sm btn-ghost" data-edit-anom="${escapeHtml(a.id)}">Editar</button>
                <button type="button" class="btn btn-sm btn-ghost" data-del-anom="${escapeHtml(a.id)}" style="color:var(--danger);">Apagar</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderAnalytics(records) {
    // 1. Yearly Bar Chart (SVG)
    const yearlyMap = new Map();
    records.forEach((r) => {
      const y = (r.date || '').slice(0, 4) || 'N/D';
      yearlyMap.set(y, (yearlyMap.get(y) || 0) + Number(r.cost || 0));
    });
    const yearlyEntries = Array.from(yearlyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));

    const yearlyEl = $('#chart-yearly');
    if (!yearlyEntries.length) {
      yearlyEl.innerHTML = '<p style="color:var(--text-muted);font-size:13.5px;margin:0;">Adiciona registos com custos para ver o gráfico anual.</p>';
    } else {
      const maxVal = Math.max(...yearlyEntries.map(([, v]) => v), 1);
      const w = 420;
      const h = 190;
      const padL = 16;
      const padR = 16;
      const padT = 26;
      const padB = 30;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const barW = Math.min(54, plotW / yearlyEntries.length - 16);

      const barsSvg = yearlyEntries
        .map(([yr, val], i) => {
          const step = plotW / yearlyEntries.length;
          const x = padL + i * step + (step - barW) / 2;
          const bh = Math.max(4, (val / maxVal) * plotH);
          const y = padT + (plotH - bh);
          return `
            <g>
              <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="6" fill="var(--primary)" />
              <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" fill="var(--text)" font-size="11.5" font-weight="600">${Math.round(val)} €</text>
              <text x="${(x + barW / 2).toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="12">${escapeHtml(yr)}</text>
            </g>
          `;
        })
        .join('');

      yearlyEl.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Despesas por ano">${barsSvg}</svg>`;
    }

    // 2. Category Breakdown
    const catEl = $('#chart-categories');
    const catMap = new Map();
    let totalCost = 0;
    records.forEach((r) => {
      const cost = Number(r.cost || 0);
      totalCost += cost;
      catMap.set(r.category || 'outro', (catMap.get(r.category || 'outro') || 0) + cost);
    });
    const catEntries = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);

    if (!catEntries.length || totalCost === 0) {
      catEl.innerHTML = '<p style="color:var(--text-muted);font-size:13.5px;margin:0;">Sem despesas registadas por categoria.</p>';
    } else {
      catEl.innerHTML = `<div class="cat-bars">
        ${catEntries
          .map(([key, val]) => {
            const cat = CATEGORIES[key] || CATEGORIES.outro;
            const pct = Math.round((val / totalCost) * 100);
            return `
              <div class="cat-bar-row">
                <div class="cat-bar-meta">
                  <span><strong>${escapeHtml(cat.label)}</strong></span>
                  <span class="tabular">${fmtEur(val)} (${pct}%)</span>
                </div>
                <div class="cat-bar-track">
                  <div class="cat-bar-fill" style="width:${pct}%;background:${cat.color};"></div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>`;
    }

    // 3. Mileage Evolution Line Chart
    const mileEl = $('#chart-mileage');
    const kmPoints = records
      .filter((r) => r.date && Number(r.km) > 0)
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));

    if (kmPoints.length < 2) {
      mileEl.innerHTML = '<p style="color:var(--text-muted);font-size:13.5px;margin:0;">Precisas de pelo menos 2 registos com quilometragem para ver a evolução.</p>';
    } else {
      const w = 780;
      const h = 210;
      const padL = 62;
      const padR = 24;
      const padT = 24;
      const padB = 34;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;

      const kms = kmPoints.map((p) => Number(p.km));
      const minKm = Math.min(...kms);
      const maxKm = Math.max(...kms);
      const kmRange = Math.max(maxKm - minKm, 1000);

      const coords = kmPoints.map((p, i) => {
        const x = padL + (i / (kmPoints.length - 1)) * plotW;
        const y = padT + plotH - ((Number(p.km) - minKm) / kmRange) * plotH;
        return { x, y, p };
      });

      const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
      const dots = coords
        .map(
          (c, i) => `
          <g>
            <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="var(--primary)" stroke="var(--surface)" stroke-width="2" />
            ${
              i === 0 || i === coords.length - 1 || coords.length <= 7
                ? `<text x="${c.x.toFixed(1)}" y="${h - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${fmtDate(c.p.date).slice(3)}</text>`
                : ''
            }
          </g>
        `
        )
        .join('');

      mileEl.innerHTML = `
        <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Evolução da quilometragem">
          <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--border)" />
          <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--border)" />
          <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" fill="var(--text-muted)" font-size="11">${Math.round(maxKm / 1000)}k km</text>
          <text x="${padL - 8}" y="${padT + plotH + 4}" text-anchor="end" fill="var(--text-muted)" font-size="11">${Math.round(minKm / 1000)}k km</text>
          <polyline fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${polyline}" />
          ${dots}
        </svg>
      `;
    }
  }

  function renderGarage(activeId) {
    const container = $('#garage-list');
    container.innerHTML = state.cars
      .map((car) => {
        const recs = getCarRecords(car.id);
        const rems = getCarReminders(car.id);
        const openAnoms = getCarAnomalies(car.id).filter((a) => a.status !== 'resolved').length;
        const total = recs.reduce((s, r) => s + Number(r.cost || 0), 0);
        const isSel = car.id === activeId;
        return `
          <article class="car-card ${isSel ? 'selected' : ''}">
            <div class="car-card-top">
              <div>
                <h3 class="car-card-name">${escapeHtml(car.make)} ${escapeHtml(car.model)}</h3>
                <div class="car-card-sub tabular">${car.year} · ${escapeHtml(car.fuel || '')} · ${fmtKm(car.km)}</div>
              </div>
              <div class="plate-badge">
                <span class="plate-eu">PT</span>
                <span class="plate-num">${escapeHtml((car.plate || '--').toUpperCase())}</span>
              </div>
            </div>
            <div class="car-card-specs">
              <div><strong>${recs.length}</strong> trocas · <strong>${rems.length}</strong> a trocar${openAnoms ? ` · <strong style="color:var(--danger);">${openAnoms} anomalia${openAnoms === 1 ? '' : 's'}</strong>` : ''} · Total: <strong class="tabular">${fmtEur(total)}</strong></div>
              ${car.vin ? `<div style="margin-top:3px;">VIN: <span style="font-family:var(--font-mono);">${escapeHtml(car.vin)}</span></div>` : ''}
              ${car.specs ? `<div style="margin-top:3px;">${escapeHtml(car.specs)}</div>` : ''}
            </div>
            <div class="car-card-actions">
              ${
                isSel
                  ? '<span class="status-badge status-ok">Selecionado</span>'
                  : `<button type="button" class="btn btn-sm btn-primary" data-select-car="${escapeHtml(car.id)}">Selecionar</button>`
              }
              <button type="button" class="btn btn-sm" data-edit-car="${escapeHtml(car.id)}">Editar</button>
              <button type="button" class="btn btn-sm btn-danger" data-del-car="${escapeHtml(car.id)}">Remover</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  /* -------------------- Modals & Forms Logic -------------------- */
  function renderDraftPhotos() {
    const list = $('#rec-photo-previews');
    list.innerHTML = draftPhotos
      .map(
        (p, idx) => `
        <div class="photo-preview-item">
          <img src="${p.dataUrl}" alt="Pré-visualização" />
          <button type="button" class="photo-remove-btn" data-remove-photo="${idx}" aria-label="Remover foto">×</button>
        </div>`
      )
      .join('');
  }

  function renderDraftAnomPhotos() {
    const list = $('#anom-photo-previews');
    if (!list) return;
    list.innerHTML = draftAnomPhotos
      .map(
        (p, idx) => `
        <div class="photo-preview-item">
          <img src="${p.dataUrl}" alt="Pré-visualização" />
          <button type="button" class="photo-remove-btn" data-remove-anom-photo="${idx}" aria-label="Remover foto">×</button>
        </div>`
      )
      .join('');
  }

  function openRecordModal(record = null, fromReminder = null, preset = null, fromAnomaly = null) {
    const car = getActiveCar();
    if (!car) {
      openCarModal();
      return;
    }
    $('#form-record').reset();
    $('#rec-id').value = record ? record.id : '';
    $('#rec-from-reminder-id').value = fromReminder ? fromReminder.id : '';
    $('#rec-from-anomaly-id').value = fromAnomaly ? fromAnomaly.id : '';
    $('#modal-record-title').textContent = record
      ? 'Editar Intervenção'
      : fromReminder
        ? `Já troquei: ${fromReminder.title}`
        : fromAnomaly
          ? `Resolver anomalia: ${fromAnomaly.title}`
          : 'Registar Intervenção';

    // Populate car selector by matrícula
    const targetCarId = record ? record.carId : car.id;
    $('#rec-car-id').innerHTML = state.cars
      .map((c) => `<option value="${escapeHtml(c.id)}" ${c.id === targetCarId ? 'selected' : ''}>${escapeHtml(c.plate.toUpperCase())} — ${escapeHtml(c.make)} ${escapeHtml(c.model)} (${c.year})</option>`)
      .join('');

    $('#rec-title').value = record
      ? record.title
      : fromReminder
        ? fromReminder.title
        : fromAnomaly
          ? `Reparação: ${fromAnomaly.title}`
          : preset
            ? preset.title
            : '';
    $('#rec-category').value = record
      ? record.category
      : fromReminder && ['revisao', 'manutencao', 'substituicao', 'ipo', 'outro'].includes(fromReminder.category)
        ? fromReminder.category
        : fromAnomaly
          ? 'manutencao'
          : preset
            ? preset.cat
            : 'revisao';
    $('#rec-date').value = record ? record.date : todayISO();
    $('#rec-km').value = record ? record.km : car.km || '';
    $('#rec-cost').value = record && record.cost ? record.cost : '';
    $('#rec-workshop').value = record ? record.workshop || '' : '';
    $('#rec-notes').value = record
      ? record.notes || ''
      : fromReminder
        ? fromReminder.notes || ''
        : fromAnomaly
          ? [fromAnomaly.obdCode ? `Erro OBD: ${fromAnomaly.obdCode}` : null, fromAnomaly.notes || null].filter(Boolean).join('\n')
          : '';

    draftPhotos = record && Array.isArray(record.photos) ? record.photos.map((p) => ({ ...p })) : [];
    renderDraftPhotos();

    const showSchedule = !record && !fromReminder;
    $('#rec-schedule-container').hidden = !showSchedule;
    $('#rec-schedule-next').checked = false;
    $('#rec-schedule-fields').hidden = true;

    openModal('modal-record');
  }

  function openCarModal(car = null, prefillPlate = '') {
    $('#form-car').reset();
    $('#car-id').value = car ? car.id : '';
    $('#modal-car-title').textContent = car ? 'Editar Veículo / Matrícula' : 'Registar Carro por Matrícula';
    $('#car-plate').value = car ? car.plate : formatPlatePT(prefillPlate);
    $('#car-make').value = car ? car.make : '';
    $('#car-model').value = car ? car.model : '';
    $('#car-year').value = car ? car.year : new Date().getFullYear();
    $('#car-fuel').value = car ? car.fuel || 'Gasóleo' : 'Gasóleo';
    $('#car-km').value = car ? car.km : '';
    $('#car-vin').value = car ? car.vin || '' : '';
    $('#car-specs').value = car ? car.specs || '' : '';
    openModal('modal-car');
  }

  function openReminderModal(rem = null) {
    const car = getActiveCar();
    if (!car) {
      openCarModal();
      return;
    }
    $('#form-reminder').reset();
    $('#rem-id').value = rem ? rem.id : '';
    $('#modal-reminder-title').textContent = rem ? 'Editar Item / Alerta' : 'Novo Item a Trocar / Alerta';
    $('#rem-title').value = rem ? rem.title : '';
    $('#rem-category').value = rem ? rem.category || 'substituicao' : 'substituicao';
    $('#rem-due-date').value = rem ? rem.dueDate || '' : '';
    $('#rem-due-km').value = rem && rem.dueKm ? rem.dueKm : '';
    $('#rem-repeat-months').value = rem && rem.repeatMonths ? rem.repeatMonths : '';
    $('#rem-repeat-km').value = rem && rem.repeatKm ? rem.repeatKm : '';
    $('#rem-notes').value = rem ? rem.notes || '' : '';
    openModal('modal-reminder');
  }

  function openAnomalyModal(anom = null) {
    const car = getActiveCar();
    if (!car) {
      openCarModal();
      return;
    }
    $('#form-anomaly').reset();
    $('#anom-id').value = anom ? anom.id : '';
    $('#modal-anomaly-title').textContent = anom ? 'Editar Anomalia' : 'Registar Anomalia Detetada';
    $('#anom-title').value = anom ? anom.title : '';
    $('#anom-severity').value = anom ? anom.severity || 'media' : 'media';
    $('#anom-status').value = anom ? anom.status || 'open' : 'open';
    $('#anom-date').value = anom ? anom.date || todayISO() : todayISO();
    $('#anom-km').value = anom && anom.km ? anom.km : car.km || '';
    $('#anom-obd').value = anom ? anom.obdCode || '' : '';
    $('#anom-context').value = anom ? anom.context || '' : '';
    $('#anom-notes').value = anom ? anom.notes || '' : '';
    draftAnomPhotos = anom && Array.isArray(anom.photos) ? anom.photos.map((p) => ({ ...p })) : [];
    renderDraftAnomPhotos();
    openModal('modal-anomaly');
  }

  /* -------------------- Print / Export -------------------- */
  function printServiceReport() {
    const car = getActiveCar();
    if (!car) return;
    const records = getCarRecords(car.id);
    const reminders = getCarReminders(car.id);
    const openAnomalies = getCarAnomalies(car.id).filter((a) => a.status !== 'resolved');
    const total = records.reduce((s, r) => s + Number(r.cost || 0), 0);

    const rows = records
      .map((r) => {
        const cat = CATEGORIES[r.category] || CATEGORIES.outro;
        return `
          <tr>
            <td>${fmtDate(r.date)}</td>
            <td>${fmtKm(r.km)}</td>
            <td>${escapeHtml(cat.label)}</td>
            <td>
              <strong>${escapeHtml(r.title)}</strong>
              ${r.notes ? `<div style="margin-top:3px;color:#444;">${escapeHtml(r.notes)}</div>` : ''}
            </td>
            <td>${escapeHtml(r.workshop || '—')}</td>
            <td style="text-align:right;white-space:nowrap;">${Number(r.cost || 0) > 0 ? fmtEur(r.cost) : '—'}</td>
          </tr>
        `;
      })
      .join('');

    const remRows = reminders
      .map(
        (rem) => `
        <tr>
          <td><strong>${escapeHtml(rem.title)}</strong>${rem.notes ? ` — ${escapeHtml(rem.notes)}` : ''}</td>
          <td>${rem.dueDate ? fmtDate(rem.dueDate) : '—'}</td>
          <td>${rem.dueKm ? fmtKm(rem.dueKm) : '—'}</td>
        </tr>`
      )
      .join('');

    const anomRows = openAnomalies
      .map((a) => {
        const sev = (SEVERITIES[a.severity] || SEVERITIES.media).label;
        return `
        <tr>
          <td>${fmtDate(a.date)}</td>
          <td>${escapeHtml(sev)}</td>
          <td>${escapeHtml(a.obdCode || '—')}</td>
          <td><strong>${escapeHtml(a.title)}</strong>${a.notes ? `<div style="margin-top:2px;color:#444;">${escapeHtml(a.notes)}</div>` : ''}</td>
        </tr>`;
      })
      .join('');

    $('#print-report').innerHTML = `
      <div class="print-header">
        <div>
          <h1>Livro de Revisões — ${escapeHtml(car.make)} ${escapeHtml(car.model)}</h1>
          <div>Matrícula: <strong>${escapeHtml(car.plate.toUpperCase())}</strong> · ${car.year} · ${escapeHtml(car.fuel || '')}</div>
        </div>
        <div style="text-align:right;">
          <img src="./icons/logo.png" alt="LumarAutos" style="height:28px;margin-bottom:4px;display:inline-block;" />
          <div>Emitido em ${fmtDate(todayISO())}</div>
        </div>
      </div>
      <div class="print-meta">
        <div><strong>Matrícula</strong><br/>${escapeHtml(car.plate.toUpperCase())}</div>
        <div><strong>Quilometragem Atual</strong><br/>${fmtKm(car.km)}</div>
        <div><strong>VIN / Quadro</strong><br/>${escapeHtml(car.vin || '—')}</div>
        <div><strong>Total Investido (${records.length} reg.)</strong><br/>${fmtEur(total)}</div>
      </div>
      ${car.specs ? `<p style="margin:0 0 14px;"><strong>Especificações:</strong> ${escapeHtml(car.specs)}</p>` : ''}
      <h2 style="font-size:14px;margin:0 0 8px;">Histórico de Intervenções (O que foi trocado / feito)</h2>
      <table class="print-table">
        <thead>
          <tr>
            <th>Data</th>
            <th>Km</th>
            <th>Categoria</th>
            <th>Intervenção / Peças</th>
            <th>Oficina</th>
            <th style="text-align:right;">Custo</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="6">Sem intervenções registadas.</td></tr>'}
        </tbody>
      </table>
      ${
        reminders.length
          ? `<h2 style="font-size:14px;margin:14px 0 8px;">Próximas Trocas &amp; Alertas</h2>
             <table class="print-table">
               <thead><tr><th>Item</th><th>Data Prevista</th><th>Km Previstos</th></tr></thead>
               <tbody>${remRows}</tbody>
             </table>`
          : ''
      }
      ${
        openAnomalies.length
          ? `<h2 style="font-size:14px;margin:14px 0 8px;">Anomalias em Aberto</h2>
             <table class="print-table">
               <thead><tr><th>Data</th><th>Gravidade</th><th>OBD</th><th>Descrição</th></tr></thead>
               <tbody>${anomRows}</tbody>
             </table>`
          : ''
      }
      <div class="print-footer">
        Documento gerado localmente na aplicação LumarAutos.
      </div>
    `;

    window.print();
  }

  function exportCSV() {
    const car = getActiveCar();
    if (!car) return;
    const records = getCarRecords(car.id);
    const header = ['Matrícula', 'Data', 'Quilometragem (km)', 'Categoria', 'Intervenção', 'Oficina', 'Custo (EUR)', 'Notas'];
    const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.map(csvCell).join(';'),
      ...records.map((r) =>
        [
          car.plate.toUpperCase(),
          r.date,
          r.km,
          (CATEGORIES[r.category] || CATEGORIES.outro).label,
          r.title,
          r.workshop || '',
          Number(r.cost || 0).toFixed(2).replace('.', ','),
          r.notes || ''
        ]
          .map(csvCell)
          .join(';')
      )
    ];

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `lumarautos-${car.plate.toLowerCase().replace(/[^a-z0-9]/g, '-')}.csv`);
    showToast('Histórico exportado em CSV');
  }

  function exportJSON() {
    const payload = {
      app: 'LumarAutos',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `lumarautos-backup-${todayISO()}.json`);
    showToast('Backup JSON guardado');
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* -------------------- Theme -------------------- */
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    const icon = $('#icon-theme');
    if (!icon) return;
    icon.innerHTML =
      theme === 'dark'
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>'
        : '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>';
  }

  /* -------------------- Tab Switching -------------------- */
  function switchTab(tab) {
    currentTab = tab;
    $$('.view-panel').forEach((p) => p.classList.toggle('active', p.id === `view-${tab}`));
    $$('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  }

  /* -------------------- Event Binding -------------------- */
  function bindEvents() {
    // Auto-format plate inputs as user types
    ['#input-plate-lookup', '#car-plate'].forEach((sel) => {
      const inp = $(sel);
      if (!inp) return;
      inp.addEventListener('input', (e) => {
        const formatted = formatPlatePT(e.target.value);
        if (e.target.value !== formatted) e.target.value = formatted;
      });
    });

    // Plate-First Quick Lookup / Register
    $('#form-plate-lookup').addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = $('#input-plate-lookup').value.trim();
      const norm = normalizePlate(raw);
      if (norm.length < 4) {
        showToast('Insere uma matrícula válida (ex.: 12-AB-34)');
        $('#input-plate-lookup').focus();
        return;
      }
      const formatted = formatPlatePT(norm);
      const found = state.cars.find((c) => normalizePlate(c.plate) === norm);
      if (found) {
        state.activeCarId = found.id;
        $('#input-plate-lookup').value = '';
        switchTab('history');
        await persistAndRender();
        showToast(`Matrícula ${found.plate} aberta (${found.make} ${found.model})`);
      } else {
        $('#input-plate-lookup').value = '';
        openCarModal(null, formatted);
        showToast(`Nova matrícula ${formatted} — completa os dados do carro`);
      }
    });

    // Navigation tabs
    $$('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Theme toggle
    $('#btn-toggle-theme').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    // Initial Peugeot 407 setup banner
    $('#btn-setup-peugeot').addEventListener('click', () => {
      const car = getActiveCar();
      if (car) openCarModal(car);
    });
    $('#btn-dismiss-setup').addEventListener('click', async () => {
      state.needsPlateSetup = false;
      await persistAndRender();
    });

    // Click active plate badge to edit vehicle/plate
    $('#btn-edit-active-plate').addEventListener('click', () => {
      const car = getActiveCar();
      if (car) openCarModal(car);
    });

    // Car switcher
    $('#car-switcher').addEventListener('change', async (e) => {
      state.activeCarId = e.target.value;
      filterYear = 'all';
      await persistAndRender();
    });

    // Quick KM modal
    $('#btn-quick-km').addEventListener('click', () => {
      const car = getActiveCar();
      if (!car) return;
      $('#quick-km-input').value = car.km || 0;
      openModal('modal-km');
    });

    $('#form-km').addEventListener('submit', async (e) => {
      e.preventDefault();
      const car = getActiveCar();
      if (!car) return;
      car.km = Math.max(0, Number($('#quick-km-input').value || 0));
      closeModal('modal-km');
      await persistAndRender();
      showToast('Quilometragem atualizada');
    });

    // Top & section triggers
    $('#btn-new-record-top').addEventListener('click', () => openRecordModal());
    $('#btn-new-record-history').addEventListener('click', () => openRecordModal());
    $('#btn-new-reminder').addEventListener('click', () => openReminderModal());
    $('#btn-new-anomaly').addEventListener('click', () => openAnomalyModal());
    $('#btn-new-car').addEventListener('click', () => openCarModal());
    $('#btn-print-report').addEventListener('click', printServiceReport);
    $('#btn-print-report-garage').addEventListener('click', printServiceReport);
    $('#btn-export-csv').addEventListener('click', exportCSV);
    $('#btn-export-json').addEventListener('click', exportJSON);

    // Import JSON
    $('#input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const imported = parsed.data || parsed;
        if (!Array.isArray(imported.cars) || !Array.isArray(imported.records)) {
          throw new Error('Formato inválido');
        }
        if (!confirm('Importar este backup vai substituir os dados atuais neste dispositivo. Continuar?')) return;
        state = {
          needsPlateSetup: false,
          activeCarId: imported.activeCarId || (imported.cars[0] ? imported.cars[0].id : null),
          cars: imported.cars,
          records: imported.records,
          reminders: Array.isArray(imported.reminders) ? imported.reminders : [],
          anomalies: Array.isArray(imported.anomalies) ? imported.anomalies : []
        };
        await persistAndRender();
        showToast('Backup importado com sucesso');
      } catch {
        showToast('Ficheiro de backup inválido');
      }
    });

    // Reset all
    $('#btn-reset-all').addEventListener('click', async () => {
      if (!confirm('Tens a certeza que queres apagar TODOS os carros, histórico, alertas e anomalias? Esta ação não pode ser desfeita.')) {
        return;
      }
      state = { needsPlateSetup: false, activeCarId: null, cars: [], records: [], reminders: [], anomalies: [] };
      await persistAndRender();
      showToast('Todos os dados foram apagados');
    });

    // Search & Filters
    $('#search-records').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const car = getActiveCar();
      if (car) renderHistory(getCarRecords(car.id), car);
    });

    $('#filter-year').addEventListener('change', (e) => {
      filterYear = e.target.value;
      const car = getActiveCar();
      if (car) renderHistory(getCarRecords(car.id), car);
    });

    $('#category-pills').addEventListener('click', (e) => {
      const pill = e.target.closest('.pill');
      if (!pill) return;
      filterCategory = pill.dataset.cat;
      $$('#category-pills .pill').forEach((p) => p.classList.toggle('active', p === pill));
      const car = getActiveCar();
      if (car) renderHistory(getCarRecords(car.id), car);
    });

    // Anomalies search & status filter
    $('#search-anomalies').addEventListener('input', (e) => {
      anomSearchQuery = e.target.value;
      const car = getActiveCar();
      if (car) renderAnomalies(getCarAnomalies(car.id));
    });

    $('#anomaly-status-pills').addEventListener('click', (e) => {
      const pill = e.target.closest('.pill');
      if (!pill) return;
      filterAnomStatus = pill.dataset.anomStatus;
      $$('#anomaly-status-pills .pill').forEach((p) => p.classList.toggle('active', p === pill));
      const car = getActiveCar();
      if (car) renderAnomalies(getCarAnomalies(car.id));
    });

    $('#anomaly-quick-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.quick-chip');
      if (!chip) return;
      $('#anom-title').value = chip.dataset.title;
      $('#anom-severity').value = chip.dataset.sev || 'media';
    });

    $('#anom-photos').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      for (const file of files.slice(0, 6)) {
        try {
          const compressed = await compressImage(file);
          draftAnomPhotos.push(compressed);
        } catch {
          showToast(`Não foi possível processar ${file.name}`);
        }
      }
      renderDraftAnomPhotos();
    });

    $('#anom-photo-previews').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-anom-photo]');
      if (!btn) return;
      draftAnomPhotos.splice(Number(btn.dataset.removeAnomPhoto), 1);
      renderDraftAnomPhotos();
    });

    // Quick chips in Record modal
    $('#record-quick-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.quick-chip');
      if (!chip) return;
      $('#rec-title').value = chip.dataset.title;
      $('#rec-category').value = chip.dataset.cat;
    });

    // Quick chips in Reminder modal
    $('#reminder-quick-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.quick-chip');
      if (!chip) return;
      const car = getActiveCar();
      $('#rem-title').value = chip.dataset.title;
      $('#rem-category').value = chip.dataset.type;
      if (chip.dataset.months) {
        $('#rem-repeat-months').value = chip.dataset.months;
        $('#rem-due-date').value = addMonthsISO(todayISO(), Number(chip.dataset.months));
      } else {
        $('#rem-repeat-months').value = '';
        $('#rem-due-date').value = '';
      }
      if (chip.dataset.km && car && Number(car.km) > 0) {
        $('#rem-repeat-km').value = chip.dataset.km;
        $('#rem-due-km').value = Number(car.km) + Number(chip.dataset.km);
      } else {
        $('#rem-repeat-km').value = chip.dataset.km || '';
        $('#rem-due-km').value = '';
      }
    });

    // Schedule next toggle in Record modal
    $('#rec-schedule-next').addEventListener('change', (e) => {
      $('#rec-schedule-fields').hidden = !e.target.checked;
    });

    // Photo uploads
    $('#rec-photos').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      for (const file of files.slice(0, 6)) {
        try {
          const compressed = await compressImage(file);
          draftPhotos.push(compressed);
        } catch {
          showToast(`Não foi possível processar ${file.name}`);
        }
      }
      renderDraftPhotos();
    });

    $('#rec-photo-previews').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-photo]');
      if (!btn) return;
      draftPhotos.splice(Number(btn.dataset.removePhoto), 1);
      renderDraftPhotos();
    });

    // Submit Record
    $('#form-record').addEventListener('submit', async (e) => {
      e.preventDefault();
      const chosenCarId = $('#rec-car-id').value;
      const car = state.cars.find((c) => c.id === chosenCarId) || getActiveCar();
      if (!car) return;

      const id = $('#rec-id').value;
      const fromRemId = $('#rec-from-reminder-id').value;
      const fromAnomId = $('#rec-from-anomaly-id').value;
      const recordData = {
        id: id || uid(),
        carId: car.id,
        title: $('#rec-title').value.trim(),
        category: $('#rec-category').value,
        date: $('#rec-date').value,
        km: Math.max(0, Number($('#rec-km').value || 0)),
        cost: Math.max(0, Number($('#rec-cost').value || 0)),
        workshop: $('#rec-workshop').value.trim(),
        notes: $('#rec-notes').value.trim(),
        photos: draftPhotos.slice()
      };

      if (id) {
        const idx = state.records.findIndex((r) => r.id === id);
        if (idx >= 0) state.records[idx] = recordData;
      } else {
        state.records.push(recordData);
      }

      state.activeCarId = car.id;
      if (recordData.km > Number(car.km || 0)) {
        car.km = recordData.km;
      }

      if (fromRemId) {
        const rem = state.reminders.find((r) => r.id === fromRemId);
        if (rem) {
          if (rem.repeatMonths || rem.repeatKm) {
            if (rem.repeatMonths) rem.dueDate = addMonthsISO(recordData.date, rem.repeatMonths);
            if (rem.repeatKm) rem.dueKm = recordData.km + Number(rem.repeatKm);
          } else {
            state.reminders = state.reminders.filter((r) => r.id !== fromRemId);
          }
        }
      }

      if (fromAnomId) {
        const anom = (state.anomalies || []).find((a) => a.id === fromAnomId);
        if (anom) {
          anom.status = 'resolved';
          anom.resolvedDate = recordData.date;
        }
      }

      if (!id && !fromRemId && $('#rec-schedule-next').checked) {
        const months = Number($('#rec-next-months').value || 0);
        const kmDelta = Number($('#rec-next-km-delta').value || 0);
        if (months > 0 || kmDelta > 0) {
          state.reminders.push({
            id: uid(),
            carId: car.id,
            title: `Próxima: ${recordData.title}`,
            category: recordData.category,
            dueDate: months > 0 ? addMonthsISO(recordData.date, months) : null,
            dueKm: kmDelta > 0 ? recordData.km + kmDelta : null,
            repeatMonths: months || null,
            repeatKm: kmDelta || null,
            notes: recordData.workshop ? `Última oficina: ${recordData.workshop}` : ''
          });
        }
      }

      closeModal('modal-record');
      await persistAndRender();
      showToast(fromAnomId ? 'Anomalia resolvida e guardada no histórico' : id ? 'Registo atualizado' : `Guardado na matrícula ${car.plate.toUpperCase()}`);
    });

    // Submit Car
    $('#form-car').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = $('#car-id').value;
      const formattedPlate = formatPlatePT($('#car-plate').value.trim()) || $('#car-plate').value.trim().toUpperCase();
      const norm = normalizePlate(formattedPlate);

      // Prevent duplicate matrícula when adding/editing
      const dup = state.cars.find((c) => normalizePlate(c.plate) === norm && c.id !== id);
      if (dup) {
        showToast(`Já existe um carro com a matrícula ${dup.plate}`);
        return;
      }

      const carData = {
        id: id || uid(),
        make: $('#car-make').value.trim(),
        model: $('#car-model').value.trim(),
        plate: formattedPlate,
        year: Number($('#car-year').value || new Date().getFullYear()),
        fuel: $('#car-fuel').value,
        km: Math.max(0, Number($('#car-km').value || 0)),
        vin: $('#car-vin').value.trim().toUpperCase(),
        specs: $('#car-specs').value.trim()
      };

      if (id) {
        const idx = state.cars.findIndex((c) => c.id === id);
        if (idx >= 0) state.cars[idx] = carData;
      } else {
        state.cars.push(carData);
        state.activeCarId = carData.id;
      }

      state.needsPlateSetup = false;
      closeModal('modal-car');
      await persistAndRender();
      showToast(id ? `Veículo ${carData.plate} atualizado` : `Matrícula ${carData.plate} adicionada`);
    });

    // Submit Reminder / Item to replace
    $('#form-reminder').addEventListener('submit', async (e) => {
      e.preventDefault();
      const car = getActiveCar();
      if (!car) return;

      const id = $('#rem-id').value;
      const remData = {
        id: id || uid(),
        carId: car.id,
        title: $('#rem-title').value.trim(),
        category: $('#rem-category').value,
        dueDate: $('#rem-due-date').value || null,
        dueKm: $('#rem-due-km').value ? Number($('#rem-due-km').value) : null,
        repeatMonths: $('#rem-repeat-months').value ? Number($('#rem-repeat-months').value) : null,
        repeatKm: $('#rem-repeat-km').value ? Number($('#rem-repeat-km').value) : null,
        notes: $('#rem-notes').value.trim()
      };

      if (id) {
        const idx = state.reminders.findIndex((r) => r.id === id);
        if (idx >= 0) state.reminders[idx] = remData;
      } else {
        state.reminders.push(remData);
      }

      closeModal('modal-reminder');
      await persistAndRender();
      showToast(id ? 'Item atualizado' : 'Adicionado a "A Trocar & Alertas"');
    });

    // Submit Anomaly
    $('#form-anomaly').addEventListener('submit', async (e) => {
      e.preventDefault();
      const car = getActiveCar();
      if (!car) return;
      if (!Array.isArray(state.anomalies)) state.anomalies = [];

      const id = $('#anom-id').value;
      const status = $('#anom-status').value || 'open';
      const existing = id ? state.anomalies.find((a) => a.id === id) : null;
      const anomData = {
        id: id || uid(),
        carId: car.id,
        title: $('#anom-title').value.trim(),
        severity: $('#anom-severity').value || 'media',
        status,
        date: $('#anom-date').value || todayISO(),
        km: $('#anom-km').value ? Math.max(0, Number($('#anom-km').value)) : null,
        obdCode: $('#anom-obd').value.trim().toUpperCase(),
        context: $('#anom-context').value.trim(),
        notes: $('#anom-notes').value.trim(),
        photos: draftAnomPhotos.slice(),
        resolvedDate: status === 'resolved' ? (existing && existing.resolvedDate ? existing.resolvedDate : todayISO()) : null
      };

      if (id) {
        const idx = state.anomalies.findIndex((a) => a.id === id);
        if (idx >= 0) state.anomalies[idx] = anomData;
      } else {
        state.anomalies.push(anomData);
      }

      if (anomData.km && anomData.km > Number(car.km || 0)) {
        car.km = anomData.km;
      }

      closeModal('modal-anomaly');
      await persistAndRender();
      showToast(id ? 'Anomalia atualizada' : 'Anomalia registada');
    });

    // Delegated clicks inside lists
    $('#records-list').addEventListener('click', async (e) => {
      const quickStart = e.target.closest('[data-quick-start]');
      if (quickStart) {
        openRecordModal(null, null, {
          title: quickStart.dataset.quickStart,
          cat: quickStart.dataset.quickCat
        });
        return;
      }
      const editBtn = e.target.closest('[data-edit-rec]');
      if (editBtn) {
        const rec = state.records.find((r) => r.id === editBtn.dataset.editRec);
        if (rec) openRecordModal(rec);
        return;
      }
      const delBtn = e.target.closest('[data-del-rec]');
      if (delBtn) {
        if (!confirm('Apagar esta intervenção do histórico?')) return;
        state.records = state.records.filter((r) => r.id !== delBtn.dataset.delRec);
        await persistAndRender();
        showToast('Registo apagado');
        return;
      }
      const thumb = e.target.closest('[data-lightbox-rec]');
      if (thumb) {
        const rec = state.records.find((r) => r.id === thumb.dataset.lightboxRec);
        const photo = rec && rec.photos && rec.photos[Number(thumb.dataset.lightboxIdx)];
        if (photo) {
          $('#lightbox-img').src = photo.dataUrl;
          $('#lightbox-caption').textContent = `${rec.title} — ${photo.name || 'Fatura'}`;
          openModal('modal-lightbox');
        }
      }
    });

    $('#reminders-list').addEventListener('click', async (e) => {
      const completeBtn = e.target.closest('[data-complete-rem]');
      if (completeBtn) {
        const rem = state.reminders.find((r) => r.id === completeBtn.dataset.completeRem);
        if (rem) openRecordModal(null, rem);
        return;
      }
      const editBtn = e.target.closest('[data-edit-rem]');
      if (editBtn) {
        const rem = state.reminders.find((r) => r.id === editBtn.dataset.editRem);
        if (rem) openReminderModal(rem);
        return;
      }
      const delBtn = e.target.closest('[data-del-rem]');
      if (delBtn) {
        if (!confirm('Apagar este item de "A Trocar & Alertas"?')) return;
        state.reminders = state.reminders.filter((r) => r.id !== delBtn.dataset.delRem);
        await persistAndRender();
        showToast('Item apagado');
      }
    });

    $('#anomalies-list').addEventListener('click', async (e) => {
      const resRecBtn = e.target.closest('[data-resolve-rec-anom]');
      if (resRecBtn) {
        const anom = (state.anomalies || []).find((a) => a.id === resRecBtn.dataset.resolveRecAnom);
        if (anom) openRecordModal(null, null, null, anom);
        return;
      }
      const toRemBtn = e.target.closest('[data-to-rem-anom]');
      if (toRemBtn) {
        const anom = (state.anomalies || []).find((a) => a.id === toRemBtn.dataset.toRemAnom);
        if (anom) {
          state.reminders.push({
            id: uid(),
            carId: anom.carId,
            title: `Resolver: ${anom.title}`,
            category: 'manutencao',
            dueDate: null,
            dueKm: null,
            repeatMonths: null,
            repeatKm: null,
            notes: [anom.obdCode ? `OBD: ${anom.obdCode}` : null, anom.notes || null].filter(Boolean).join(' · ')
          });
          await persistAndRender();
          showToast('Adicionado a "A Trocar & Alertas"');
        }
        return;
      }
      const quickResBtn = e.target.closest('[data-quick-resolve-anom]');
      if (quickResBtn) {
        const anom = (state.anomalies || []).find((a) => a.id === quickResBtn.dataset.quickResolveAnom);
        if (anom) {
          anom.status = 'resolved';
          anom.resolvedDate = todayISO();
          await persistAndRender();
          showToast('Anomalia marcada como resolvida');
        }
        return;
      }
      const reopenBtn = e.target.closest('[data-reopen-anom]');
      if (reopenBtn) {
        const anom = (state.anomalies || []).find((a) => a.id === reopenBtn.dataset.reopenAnom);
        if (anom) {
          anom.status = 'open';
          anom.resolvedDate = null;
          await persistAndRender();
          showToast('Anomalia reaberta');
        }
        return;
      }
      const editBtn = e.target.closest('[data-edit-anom]');
      if (editBtn) {
        const anom = (state.anomalies || []).find((a) => a.id === editBtn.dataset.editAnom);
        if (anom) openAnomalyModal(anom);
        return;
      }
      const delBtn = e.target.closest('[data-del-anom]');
      if (delBtn) {
        if (!confirm('Apagar esta anomalia?')) return;
        state.anomalies = (state.anomalies || []).filter((a) => a.id !== delBtn.dataset.delAnom);
        await persistAndRender();
        showToast('Anomalia apagada');
        return;
      }
      const thumb = e.target.closest('[data-lightbox-anom]');
      if (thumb) {
        const anom = (state.anomalies || []).find((a) => a.id === thumb.dataset.lightboxAnom);
        const photo = anom && anom.photos && anom.photos[Number(thumb.dataset.lightboxIdx)];
        if (photo) {
          $('#lightbox-img').src = photo.dataUrl;
          $('#lightbox-caption').textContent = `${anom.title} — ${photo.name || 'Foto'}`;
          openModal('modal-lightbox');
        }
      }
    });

    $('#garage-list').addEventListener('click', async (e) => {
      const selBtn = e.target.closest('[data-select-car]');
      if (selBtn) {
        state.activeCarId = selBtn.dataset.selectCar;
        await persistAndRender();
        showToast('Matrícula selecionada');
        return;
      }
      const editBtn = e.target.closest('[data-edit-car]');
      if (editBtn) {
        const car = state.cars.find((c) => c.id === editBtn.dataset.editCar);
        if (car) openCarModal(car);
        return;
      }
      const delBtn = e.target.closest('[data-del-car]');
      if (delBtn) {
        const car = state.cars.find((c) => c.id === delBtn.dataset.delCar);
        if (!car) return;
        if (!confirm(`Remover "${car.make} ${car.model} (${car.plate})" e todo o seu histórico?`)) return;
        state.cars = state.cars.filter((c) => c.id !== car.id);
        state.records = state.records.filter((r) => r.carId !== car.id);
        state.reminders = state.reminders.filter((r) => r.carId !== car.id);
        state.anomalies = (state.anomalies || []).filter((a) => a.carId !== car.id);
        if (state.activeCarId === car.id) {
          state.activeCarId = state.cars[0] ? state.cars[0].id : null;
        }
        await persistAndRender();
        showToast('Veículo removido');
      }
    });

    // Close modals
    $$('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    $$('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        $$('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
      }
    });

    // PWA Install Prompt & Fallback Guide
    const isStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

    const installBtn = $('#btn-install-pwa');
    if (isStandalone()) {
      installBtn.hidden = true;
    }

    function openInstallGuide() {
      const ua = navigator.userAgent || '';
      const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isAndroid = /Android/i.test(ua);
      const isInApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|MicroMessenger|wv\)/i.test(ua);

      let html = '';
      if (isInApp) {
        html += '<p style="margin:0 0 10px;font-size:13px;color:var(--warn);"><strong>Estás num browser interno de outra app.</strong> Copia o link abaixo e abre no <strong>Chrome</strong> ou <strong>Safari</strong> para instalar.</p>';
      }

      if (isIOS) {
        html += `
          <ol class="install-steps">
            <li>Abre este site no <strong>Safari</strong> (se ainda não estiveres no Safari).</li>
            <li>Toca no botão <strong>Partilhar</strong> (quadrado com seta para cima na barra inferior).</li>
            <li>Desliza para baixo e escolhe <strong>Adicionar ao ecrã principal</strong> → <strong>Adicionar</strong>.</li>
          </ol>`;
      } else if (isAndroid) {
        html += `
          <ol class="install-steps">
            <li>Abre este link no <strong>Google Chrome</strong> ou <strong>Edge</strong>.</li>
            <li>Toca nos <strong>3 pontinhos (⋮)</strong> no canto superior direito.</li>
            <li>Escolhe <strong>Instalar aplicação</strong> ou <strong>Adicionar ao ecrã principal</strong> e confirma.</li>
          </ol>`;
      } else {
        html += `
          <ol class="install-steps">
            <li>No <strong>Chrome</strong> ou <strong>Edge</strong>, clica no ícone de <strong>Instalar</strong> no lado direito da barra de endereço.</li>
            <li>Ou abre o menu <strong>⋮</strong> → <strong>Guardar e partilhar</strong> → <strong>Instalar LumarAutos</strong>.</li>
          </ol>`;
      }

      $('#install-guide-content').innerHTML = html;
      openModal('modal-install');
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (!isStandalone()) installBtn.hidden = false;
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      installBtn.hidden = true;
      closeModal('modal-install');
      showToast('LumarAutos instalada com sucesso!');
    });

    installBtn.addEventListener('click', async () => {
      if (isStandalone()) {
        showToast('A app LumarAutos já está instalada!');
        installBtn.hidden = true;
        return;
      }
      if (deferredInstallPrompt) {
        try {
          await deferredInstallPrompt.prompt();
          const { outcome } = await deferredInstallPrompt.userChoice;
          deferredInstallPrompt = null;
          if (outcome === 'accepted') {
            installBtn.hidden = true;
            showToast('A instalar LumarAutos...');
          } else {
            showToast('Podes instalar a qualquer momento.');
          }
          return;
        } catch {
          deferredInstallPrompt = null;
        }
      }
      openInstallGuide();
    });

    $('#btn-copy-app-url').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast('Link copiado! Abre no Chrome ou Safari.');
      } catch {
        showToast(window.location.href);
      }
    });
  }

  /* -------------------- Bootstrap -------------------- */
  async function init() {
    initTheme();
    bindEvents();

    const loaded = await Storage.load();
    if (loaded && Array.isArray(loaded.cars)) {
      state = loaded;
      if (!Array.isArray(state.anomalies)) state.anomalies = [];
    } else {
      state = createInitialState();
      await Storage.save(state);
    }
    render();

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
    }
  }

  init();
})();
