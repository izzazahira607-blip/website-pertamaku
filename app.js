'use strict';

const KEY = 'dompetku.v1';
const TYPE = { out: 'Pengeluaran', in: 'Pemasukan', trf: 'Transfer antar dompet' };
const CATS = {
  out: ['Makan & Minum', 'Transportasi', 'Kos & Tempat Tinggal', 'UKT & Pendidikan', 'Buku & Alat Tulis', 'Pulsa & Internet', 'Belanja', 'Hiburan', 'Kesehatan', 'Organisasi & Kegiatan', 'Lainnya'],
  in: ['Uang Saku', 'Beasiswa', 'Kerja Paruh Waktu', 'Hadiah', 'Lainnya'],
};
const KINDS = {
  target: { label: 'Target tabungan', name: 'Nama target', total: 'Jumlah target (Rp)', done: 'Sudah terkumpul (Rp)', act: 'Setor' },
  utang: { label: 'Utang saya', name: 'Dipinjam dari', total: 'Jumlah utang (Rp)', done: 'Sudah dibayar (Rp)', act: 'Bayar' },
  piutang: { label: 'Piutang', name: 'Peminjam', total: 'Jumlah piutang (Rp)', done: 'Sudah diterima (Rp)', act: 'Terima' },
};

/* ---------- Utilitas ---------- */
const $ = (s) => document.querySelector(s);
const rp = (n) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const thisMonth = today().slice(0, 7);
const fmtDate = (d) => new Date(d + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const monthShort = (m) => new Date(m + '-01T00:00').toLocaleDateString('id-ID', { month: 'short' });
const daysInMonth = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate();
const shiftMonth = (m, n) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const pctOf = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const meter = (pct, cls = '') => `<div class="meter ${cls}"><i style="width:${Math.min(100, pct)}%"></i></div>`;
const dlg = $('#dlg');

const toast = (msg) => {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 3000);
};

/* ---------- Data & penyimpanan ---------- */
const defaults = () => ({
  wallets: [{ id: uid(), name: 'Tunai', balance: 0 }],
  tx: [],
  budgets: {},
  items: [],
  theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
});
const load = () => {
  try { return { ...defaults(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return defaults(); }
};
let db = load();
const ui = { view: 'ringkasan', month: thisMonth, q: '', type: '', cat: '', wallet: '' };
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { toast('Gagal menyimpan: penyimpanan peramban penuh atau diblokir.'); }
};

const wName = (id) => db.wallets.find((w) => w.id === id)?.name ?? 'Dompet dihapus';
const walletOpts = () => db.wallets.map((w) => [w.id, w.name]);
const balance = (w) => db.tx.reduce((s, t) => s + (t.wallet === w.id ? (t.type === 'in' ? t.amount : -t.amount) : 0) + (t.to === w.id ? t.amount : 0), w.balance);
const mon = () => ui.month || thisMonth;
const inMonth = (m) => db.tx.filter((t) => t.date.startsWith(m));
const total = (list, type) => list.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
const spentByCat = (list) => list.filter((t) => t.type === 'out').reduce((o, t) => ({ ...o, [t.cat]: (o[t.cat] || 0) + t.amount }), {});
const left = (i) => i.amount - i.paid;

/* ---------- Formulir dinamis ---------- */
const ATTR = { number: (f) => `min="${f.min ?? 1}" step="1" inputmode="numeric"`, text: () => 'maxlength="80"' };
const fieldHtml = (v) => (f) => {
  const val = v[f.name] ?? '';
  const control = f.type === 'select'
    ? `<select name="${f.name}">${f.options.map(([o, l]) => `<option value="${esc(o)}"${o === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
    : `<input name="${f.name}" type="${f.type}" value="${esc(val)}" ${f.required === false ? '' : 'required'} ${ATTR[f.type]?.(f) ?? ''}>`;
  return `<label>${f.label}${control}</label>`;
};
const readForm = (f) => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, f.elements[k].type === 'number' && v !== '' ? Number(v) : v]));

function openForm(title, fields, values, onSave) {
  const f = $('#form');
  f.innerHTML = `<h2>${esc(title)}</h2>${fields(values).map(fieldHtml(values)).join('')}
    <div class="row"><button type="button" data-act="close">Batal</button><button class="primary">Simpan</button></div>`;
  f.onchange = (e) => e.target.name === 'type' && openForm(title, fields, readForm(f), onSave);
  f.onsubmit = (e) => {
    e.preventDefault();
    const error = onSave(readForm(f));
    if (error) return toast(error);
    save();
    render();
    dlg.close();
  };
  if (!dlg.open) dlg.showModal();
}

/* ---------- Transaksi ---------- */
const txFields = (v) => {
  const type = v.type || 'out';
  return [
    { name: 'type', label: 'Jenis', type: 'select', options: Object.entries(TYPE) },
    { name: 'amount', label: 'Nominal (Rp)', type: 'number' },
    { name: 'wallet', label: type === 'trf' ? 'Dompet asal' : 'Dompet', type: 'select', options: walletOpts() },
    type === 'trf'
      ? { name: 'to', label: 'Dompet tujuan', type: 'select', options: walletOpts() }
      : { name: 'cat', label: 'Kategori', type: 'select', options: CATS[type].map((c) => [c, c]) },
    { name: 'date', label: 'Tanggal', type: 'date' },
    { name: 'note', label: 'Catatan (opsional)', type: 'text', required: false },
  ];
};
const saveTx = (id) => (d) => {
  if (d.type === 'trf' && d.to === d.wallet) return 'Dompet asal dan tujuan harus berbeda.';
  const t = { ...d, cat: d.type === 'trf' ? 'Transfer' : d.cat, id: id || uid() };
  db.tx = id ? db.tx.map((x) => (x.id === id ? t : x)) : [...db.tx, t];
};
const txForm = (t = { type: 'out', date: today(), wallet: db.wallets[0].id }) =>
  openForm(t.id ? 'Ubah transaksi' : 'Tambah transaksi', txFields, t, saveTx(t.id));

const filtered = () => db.tx
  .filter((t) => (!ui.month || t.date.startsWith(ui.month))
    && (!ui.type || t.type === ui.type)
    && (!ui.cat || t.cat === ui.cat)
    && (!ui.wallet || t.wallet === ui.wallet || t.to === ui.wallet)
    && `${t.note} ${t.cat}`.toLowerCase().includes(ui.q.toLowerCase()))
  .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

const txRow = (t) => {
  const route = t.type === 'trf' ? `${wName(t.wallet)} → ${wName(t.to)}` : wName(t.wallet);
  const sign = { in: '+', out: '−', trf: '' }[t.type];
  return `<li class="tx"><div><b>${esc(t.note || t.cat)}</b><small>${fmtDate(t.date)} · ${esc(t.cat)} · ${esc(route)}</small></div>
    <span class="amt ${t.type}">${sign}${rp(t.amount)}</span>
    <span class="acts"><button class="ghost" data-act="edit-tx" data-id="${t.id}" aria-label="Ubah transaksi">✎</button><button class="ghost" data-act="del-tx" data-id="${t.id}" aria-label="Hapus transaksi">🗑</button></span></li>`;
};
function txList() {
  const list = filtered();
  const head = `<p class="mut">${list.length} transaksi · masuk ${rp(total(list, 'in'))} · keluar ${rp(total(list, 'out'))}</p>`;
  return head + (list.length ? `<ul class="card">${list.map(txRow).join('')}</ul>` : '<p class="card mut">Tidak ada transaksi yang cocok. Tekan tombol + untuk menambah transaksi.</p>');
}

/* ---------- Tampilan ---------- */
const monthCtl = (value) => `<label class="mon">Bulan<input type="month" id="mon" value="${value}"></label>`;
const filterSelect = (name, label, options) => `<select data-f="${name}" aria-label="${label}"><option value="">${label}</option>${options.map(([v, l]) => `<option value="${esc(v)}"${v === ui[name] ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

function viewSummary() {
  const m = mon(), list = inMonth(m), spent = spentByCat(list);
  const inc = total(list, 'in'), exp = total(list, 'out');
  const saldo = db.wallets.reduce((s, w) => s + balance(w), 0);
  const daily = exp / (m === thisMonth ? new Date().getDate() : daysInMonth(m));
  const runway = daily > 0
    ? `Dengan rata-rata pengeluaran ${rp(daily)} per hari, total saldo cukup untuk sekitar ${Math.max(0, Math.floor(saldo / daily))} hari.`
    : 'Belum ada pengeluaran pada bulan ini.';
  const alerts = CATS.out.filter((c) => db.budgets[c] && spent[c] >= db.budgets[c] * 0.8)
    .map((c) => `<p class="alert">⚠ ${esc(c)}: ${pctOf(spent[c], db.budgets[c])}% anggaran terpakai</p>`).join('');
  const data = Array.from({ length: 6 }, (_, i) => shiftMonth(m, i - 5)).map((k) => ({ k, i: total(inMonth(k), 'in'), o: total(inMonth(k), 'out') }));
  const max = Math.max(1, ...data.flatMap((d) => [d.i, d.o]));
  const bars = data.map((d) => `<div class="bar"><div class="cols"><i style="height:${(d.i / max) * 100}%" title="Pemasukan ${rp(d.i)}"></i><i class="out" style="height:${(d.o / max) * 100}%" title="Pengeluaran ${rp(d.o)}"></i></div><small>${monthShort(d.k)}</small></div>`).join('');
  const cats = Object.entries(spent).sort((a, b) => b[1] - a[1])
    .map(([c, v]) => `<div class="line"><span>${esc(c)}</span><span>${rp(v)} · ${pctOf(v, exp)}%</span></div>${meter(pctOf(v, exp))}`).join('') || '<p class="mut">Belum ada pengeluaran.</p>';
  return `${monthCtl(m)}
    <section class="grid">
      <div class="card stat"><small>Total saldo</small><b>${rp(saldo)}</b></div>
      <div class="card stat"><small>Pemasukan</small><b class="amt in">${rp(inc)}</b></div>
      <div class="card stat"><small>Pengeluaran</small><b class="amt out">${rp(exp)}</b></div>
      <div class="card stat"><small>Selisih bulan ini</small><b>${rp(inc - exp)}</b></div>
      <div class="card stat"><small>Rasio menabung</small><b>${inc > 0 ? pctOf(inc - exp, inc) + '%' : '–'}</b></div>
    </section>
    <section class="card"><h2>Perkiraan dan peringatan</h2><p>${runway}</p>${alerts}</section>
    <section class="card"><h2>Tren 6 bulan terakhir</h2><div class="chart">${bars}</div><p class="legend"><i></i>Pemasukan<i class="out"></i>Pengeluaran</p></section>
    <section class="card"><h2>Pengeluaran per kategori</h2>${cats}</section>`;
}

const viewTx = () => `<div class="filters">${monthCtl(ui.month)}
  <input type="search" data-f="q" placeholder="Cari catatan atau kategori" aria-label="Cari transaksi" value="${esc(ui.q)}">
  ${filterSelect('type', 'Semua jenis', Object.entries(TYPE))}
  ${filterSelect('cat', 'Semua kategori', [...new Set([...CATS.out, ...CATS.in, 'Transfer'])].map((c) => [c, c]))}
  ${filterSelect('wallet', 'Semua dompet', walletOpts())}
  <button data-act="all-time">Semua waktu</button></div>
  <div id="list">${txList()}</div>`;

function viewBudget() {
  const spent = spentByCat(inMonth(mon()));
  const sumB = CATS.out.reduce((s, c) => s + (db.budgets[c] || 0), 0);
  const sumS = CATS.out.reduce((s, c) => s + (spent[c] || 0), 0);
  const rows = CATS.out.map((c) => {
    const b = db.budgets[c] || 0, s = spent[c] || 0, p = pctOf(s, b);
    const state = !b ? 'Anggaran belum diatur' : s > b ? `Melebihi ${rp(s - b)}` : `Sisa ${rp(b - s)}`;
    return `<article class="card"><div class="line"><b>${esc(c)}</b><span>${rp(s)}${b ? ' / ' + rp(b) : ''}</span></div>${b ? meter(p, p >= 100 ? 'over' : p >= 80 ? 'warn' : '') : ''}
      <div class="line"><small>${state}</small><button data-act="set-budget" data-c="${esc(c)}">Atur anggaran</button></div></article>`;
  }).join('');
  return `${monthCtl(mon())}
    <section class="grid"><div class="card stat"><small>Total anggaran</small><b>${rp(sumB)}</b></div><div class="card stat"><small>Terpakai</small><b>${rp(sumS)}</b></div><div class="card stat"><small>Sisa anggaran</small><b>${rp(sumB - sumS)}</b></div></section>${rows}`;
}

const dueInfo = (i) => {
  if (left(i) <= 0) return 'Lunas ✓';
  if (!i.due) return `Sisa ${rp(left(i))}`;
  const days = Math.round((new Date(i.due + 'T00:00') - new Date(today() + 'T00:00')) / 864e5);
  if (days < 0) return `Terlambat ${-days} hari`;
  const need = i.kind === 'target' ? ` · sisihkan ± ${rp(Math.ceil(left(i) / Math.max(1, days / 30)))} per bulan` : '';
  return `${days} hari lagi${need}`;
};
function viewItems(kinds) {
  const list = db.items.filter((i) => kinds.includes(i.kind));
  const stats = kinds.map((k) => `<div class="card stat"><small>Sisa ${KINDS[k].label.toLowerCase()}</small><b>${rp(list.filter((i) => i.kind === k).reduce((s, i) => s + left(i), 0))}</b></div>`).join('');
  const adds = kinds.map((k) => `<button class="primary" data-act="add-item" data-k="${k}">+ ${KINDS[k].label}</button>`).join('');
  const cards = list.map((i) => {
    const p = pctOf(i.paid, i.amount);
    return `<article class="card"><div class="line"><b>${esc(i.name)}</b><small>${KINDS[i.kind].label}</small></div>${meter(p, left(i) <= 0 ? 'ok' : '')}
      <div class="line"><span>${rp(i.paid)} dari ${rp(i.amount)} (${p}%)</span><small>${dueInfo(i)}</small></div>
      <div class="row">${left(i) > 0 ? `<button class="primary" data-act="pay-item" data-id="${i.id}">${KINDS[i.kind].act}</button>` : ''}<button data-act="edit-item" data-id="${i.id}">Ubah</button><button data-act="del-item" data-id="${i.id}">Hapus</button></div></article>`;
  }).join('') || '<p class="card mut">Belum ada data. Tekan tombol tambah di atas untuk mulai mencatat.</p>';
  return `<section class="grid">${stats}</section><div class="row start">${adds}</div>${cards}`;
}

const viewWallets = () => `<section class="card"><div class="line"><h2>Dompet dan rekening</h2><button class="primary" data-act="add-wallet">+ Dompet</button></div>
  <ul>${db.wallets.map((w) => `<li class="tx"><div><b>${esc(w.name)}</b><small>Saldo awal ${rp(w.balance)}</small></div><span><b>${rp(balance(w))}</b></span>
    <span class="acts"><button class="ghost" data-act="edit-wallet" data-id="${w.id}" aria-label="Ubah dompet">✎</button><button class="ghost" data-act="del-wallet" data-id="${w.id}" aria-label="Hapus dompet">🗑</button></span></li>`).join('')}</ul></section>`;

const viewData = () => `<section class="card"><h2>Penyimpanan data</h2>
  <p>Seluruh data (${db.tx.length} transaksi, ${db.wallets.length} dompet) tersimpan otomatis di peramban perangkat ini dan tidak hilang saat halaman dimuat ulang. Data tidak berpindah ke perangkat lain, sehingga buatlah cadangan secara berkala.</p>
  <div class="row start"><button class="primary" data-act="backup">Unduh cadangan (JSON)</button><label class="btn">Pulihkan cadangan<input type="file" id="restore" accept="application/json" hidden></label><button data-act="export-csv">Ekspor transaksi (CSV)</button></div></section>
  <section class="card"><h2>Hapus semua data</h2><p>Tindakan ini menghapus seluruh catatan dan tidak dapat dibatalkan.</p><div class="row start"><button class="danger" data-act="reset">Hapus semua data</button></div></section>`;

const VIEWS = {
  ringkasan: ['Ringkasan', viewSummary, '📊'],
  transaksi: ['Transaksi', viewTx, '🧾'],
  anggaran: ['Anggaran', viewBudget, '🎯'],
  target: ['Target', () => viewItems(['target']), '🐷'],
  utang: ['Utang', () => viewItems(['utang', 'piutang']), '🤝'],
  dompet: ['Dompet', viewWallets, '👛'],
  data: ['Data', viewData, '💾'],
};
function render() {
  document.documentElement.dataset.theme = db.theme;
  $('#nav').innerHTML = Object.entries(VIEWS).map(([k, [label, , icon]]) => `<button data-act="nav" data-v="${k}" class="${k === ui.view ? 'on' : ''}"><span aria-hidden="true">${icon}</span> ${label}</button>`).join('');
  $('#view').innerHTML = VIEWS[ui.view][1]();
}

/* ---------- Aksi ---------- */
const remove = (list, id, what) => {
  if (!confirm(`Hapus ${what}?`)) return;
  db[list] = db[list].filter((x) => x.id !== id);
  save();
  render();
};
const itemForm = (kind, item = { paid: 0 }) => openForm(
  `${item.id ? 'Ubah' : 'Tambah'} ${KINDS[kind].label.toLowerCase()}`,
  () => [
    { name: 'name', label: KINDS[kind].name, type: 'text' },
    { name: 'amount', label: KINDS[kind].total, type: 'number' },
    { name: 'paid', label: KINDS[kind].done, type: 'number', min: 0 },
    { name: 'due', label: 'Tenggat (opsional)', type: 'date', required: false },
  ],
  item,
  (d) => {
    if (d.paid > d.amount) return 'Jumlah yang sudah terbayar tidak boleh melebihi total.';
    const i = { ...d, kind, id: item.id || uid() };
    db.items = item.id ? db.items.map((x) => (x.id === i.id ? i : x)) : [...db.items, i];
  },
);
const walletForm = (w = { balance: 0 }) => openForm(
  w.id ? 'Ubah dompet' : 'Tambah dompet',
  () => [{ name: 'name', label: 'Nama dompet (mis. Tunai, BRI, DANA)', type: 'text' }, { name: 'balance', label: 'Saldo awal (Rp)', type: 'number', min: 0 }],
  w,
  (d) => { db.wallets = w.id ? db.wallets.map((x) => (x.id === w.id ? { ...d, id: w.id } : x)) : [...db.wallets, { ...d, id: uid() }]; },
);
const find = (list, id) => db[list].find((x) => x.id === id);

const download = (name, text, type) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const exportCsv = () => {
  const head = ['Tanggal', 'Jenis', 'Kategori', 'Dompet', 'Dompet tujuan', 'Nominal', 'Catatan'];
  const rows = [...db.tx].sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [t.date, TYPE[t.type], t.cat, wName(t.wallet), t.to ? wName(t.to) : '', t.amount, t.note]);
  download(`dompetku-transaksi-${today()}.csv`, '\uFEFF' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n'), 'text/csv');
};
const restore = (file) => file.text().then((txt) => {
  const d = JSON.parse(txt);
  if (!Array.isArray(d.wallets) || !d.wallets.length || !Array.isArray(d.tx)) throw new Error('format');
  if (!confirm('Data saat ini akan diganti dengan isi cadangan. Lanjutkan?')) return;
  db = { ...defaults(), ...d };
  save();
  render();
  toast('Data berhasil dipulihkan.');
}).catch(() => toast('Berkas cadangan tidak valid.'));

const actions = {
  nav: ({ v }) => { ui.view = v; render(); scrollTo(0, 0); },
  close: () => dlg.close(),
  'toggle-theme': () => { db.theme = db.theme === 'dark' ? 'light' : 'dark'; save(); render(); },
  'all-time': () => { ui.month = ''; render(); },
  'add-tx': () => txForm(),
  'edit-tx': ({ id }) => txForm(find('tx', id)),
  'del-tx': ({ id }) => remove('tx', id, 'transaksi ini'),
  'set-budget': ({ c }) => openForm(`Anggaran ${c}`, () => [{ name: 'amount', label: 'Anggaran per bulan (Rp). Isi 0 untuk menghapus.', type: 'number', min: 0 }], { amount: db.budgets[c] ?? '' },
    (d) => { if (d.amount > 0) db.budgets[c] = d.amount; else delete db.budgets[c]; }),
  'add-item': ({ k }) => itemForm(k),
  'edit-item': ({ id }) => itemForm(find('items', id).kind, find('items', id)),
  'pay-item': ({ id }) => {
    const i = find('items', id);
    openForm(`${KINDS[i.kind].act}: ${i.name}`, () => [{ name: 'amount', label: `Jumlah (Rp), maksimal ${rp(left(i))}`, type: 'number' }], {},
      (d) => { i.paid = Math.min(i.amount, i.paid + d.amount); });
  },
  'del-item': ({ id }) => remove('items', id, 'catatan ini'),
  'add-wallet': () => walletForm(),
  'edit-wallet': ({ id }) => walletForm(find('wallets', id)),
  'del-wallet': ({ id }) => {
    if (db.wallets.length === 1) return toast('Minimal harus ada satu dompet.');
    if (db.tx.some((t) => t.wallet === id || t.to === id)) return toast('Dompet masih dipakai transaksi. Hapus transaksinya terlebih dahulu.');
    remove('wallets', id, 'dompet ini');
  },
  backup: () => download(`dompetku-cadangan-${today()}.json`, JSON.stringify(db, null, 2), 'application/json'),
  'export-csv': exportCsv,
  reset: () => {
    if (!confirm('Hapus SELURUH data? Tindakan ini tidak dapat dibatalkan.')) return;
    db = { ...defaults(), theme: db.theme };
    save();
    render();
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) actions[el.dataset.act](el.dataset);
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'mon') { ui.month = el.value; render(); }
  else if (el.id === 'restore' && el.files[0]) restore(el.files[0]);
  else if (el.dataset.f && el.dataset.f !== 'q') { ui[el.dataset.f] = el.value; render(); }
});
document.addEventListener('input', (e) => {
  if (e.target.dataset.f !== 'q') return;
  ui.q = e.target.value;
  $('#list').innerHTML = txList();
});

render();
navigator.storage?.persist?.();
