/* Rebuild: the receipt-first app, loaded last. One floating bar of five (Home, Vault, +, Returns, My vibe).
   Home shows the money still returnable and the one return that can't wait. Vault keeps every receipt (All, Can return,
   Warranty, Gifts), each receipt opens full and can be shown at the store. Returns follows every return to the money.
   Everything else (scan, item, return steps, My vibe, settings) is still drawn by the earlier layers, and every button
   reuses their actions (data-add, data-open, data-return, data-view, data-tab, data-menu-go). */
const renderBeforeRebuild = render;
const RB_VIEWS = ['home', 'overview', 'purchases', 'returns', 'receipt'];
let rbSeg = 'all', rbChip = '', rbRetTab = 'action', rbReceipt = '', rbQuery = '', rbFiles = null, rbFilesLoading = false;

const rbIc = (n, cls) => `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="assets/icons.svg#${n}"/></svg>`;
const rbDays = i => C.days(C.due(i), today());
const rbOpen = i => !['started', 'shipped', 'received', 'kept'].includes(i.status) && i.outcome !== 'final' && C.active(i, today());
const rbMine = () => items.filter(i => !i.test);
const rbDate = (d, o) => d ? C.parseDate(d).toLocaleDateString('en-US', o || { weekday: 'short', month: 'short', day: 'numeric' }) : '';

/* Money with the cents in grey: $1,284.37 */
function rbMoney(n) {
  const [d, c] = (Number(n) || 0).toFixed(2).split('.');
  return `<span class="rb-money">$${Number(d).toLocaleString('en-US')}<span class="rb-c">.${c}</span></span>`;
}

/* The store's initial on its own colour, so a row reads at a glance without a logo. */
const RB_STORE = { target: '#cc0000', zara: '#111214', 'best buy': '#0046be', amazon: '#232f3e', walmart: '#0071ce', costco: '#005daa', apple: '#6e6e73', nike: '#f15a22', 'home depot': '#f96302', 'the home depot': '#f96302', sephora: '#111214', nordstrom: '#2b2b2b', shein: '#222', 'fashion nova': '#111214' };
function rbLogo(store) {
  const s = String(store || '').trim(), k = s.toLowerCase();
  let col = RB_STORE[k];
  if (!col) { let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) % 360; col = `hsl(${h} 38% 38%)`; }
  return `<span class="rb-logo" style="background:${col}" aria-hidden="true">${esc((s.replace(/^the\s+/i, '')[0] || '?').toUpperCase())}</span>`;
}

/* Time left, said the same way everywhere: Today, Tomorrow, 2 days … 6 days, then a weekday and date. */
function rbLeft(i) {
  const n = rbDays(i);
  if (i.status === 'received') return ['ok', 'Refunded'];
  if (i.status === 'kept') return ['g', 'Kept'];
  if (['started', 'shipped'].includes(i.status)) return ['ok', 'On its way'];
  if (n === null) return ['e', 'Needs a date'];
  if (n < 0) return ['g', 'Closed'];
  if (!i.confirmed && !i.dateSet) return ['e', 'Estimated'];
  const word = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? `${n} days` : rbDate(C.due(i), n < 30 ? undefined : { month: 'short', day: 'numeric' });
  return [n <= 2 ? 'r' : n < 7 ? 'a' : 'g', word];
}
const rbPill = ([c, t]) => `<span class="rb-pill ${c}">${esc(t)}</span>`;

function rbRow(i, sub, attrs) {
  return `<button class="rb-row" ${attrs || `data-open="${esc(i.id)}"`}>${rbLogo(i.retailer)}<span class="rb-t"><b>${esc(i.name)}</b><small>${esc(sub)}</small></span><span class="rb-r"><b class="rb-amt">${money(i.price)}</b>${rbPill(rbLeft(i))}</span></button>`;
}
const rbSub = i => { const d = C.due(i); return d ? `${rbDays(i) < 0 ? 'Closed' : 'Closes'} ${rbDate(d)} · ${i.channel === 'store' ? 'In store' : 'Online'}` : `${esc(i.retailer)} · add the return window`; };

function rbHead(title, count, right) {
  return `<header class="rb-head"><h1 class="rb-title">${title}${count ? ` <span class="rb-count">${count}</span>` : ''}</h1>${right || ''}</header>`;
}
const rbAvatar = () => `<button class="rb-ava" data-view="settings" aria-label="Open my profile">${typeof avatarInner === 'function' ? avatarInner() : ''}</button>`;

/* ---------- Receipts: items bought together share a purchase ---------- */
function rbReceipts() {
  const map = new Map();
  for (const i of rbMine()) {
    const k = i.purchaseId || i.id;
    if (!map.has(k)) map.set(k, { id: k, items: [], store: i.retailer, date: i.purchased, channel: i.channel });
    const r = map.get(k); r.items.push(i);
    if (!r.date || (i.purchased && i.purchased < r.date)) r.date = i.purchased;
  }
  const list = [...map.values()];
  for (const r of list) {
    r.total = r.items.reduce((n, i) => n + (Number(i.price) || 0), 0);
    r.open = r.items.filter(rbOpen).sort((a, b) => (rbDays(a) ?? 1e9) - (rbDays(b) ?? 1e9));
    r.gift = r.items.some(i => i.gift);
    r.file = rbFiles && rbFiles[r.id];
  }
  return list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
async function rbLoadFiles() {
  if (rbFiles || rbFilesLoading || !window.Account || !Account.api) return;
  rbFilesLoading = true;
  try {
    const { purchases } = await Account.api('GET', '/api/purchases');
    rbFiles = Object.fromEntries((purchases || []).map(p => [p.id, p]));
    if (RB_VIEWS.includes(view)) render();
  } catch { rbFiles = {}; } finally { rbFilesLoading = false; }
}

/* ---------- Home ---------- */
function rbHome() {
  const open = rbMine().filter(rbOpen).sort((a, b) => (rbDays(a) ?? 1e9) - (rbDays(b) ?? 1e9));
  const stake = open.filter(i => C.eligible(i, today())).reduce((n, i) => n + (Number(i.price) || 0), 0);
  const back = items.filter(i => i.status === 'received').reduce((n, i) => n + (Number(i.received) || 0), 0);
  const dot = typeof stAlertsNew === 'function' ? stAlertsNew() : false;
  const head = `<header class="rb-top">${rbAvatar()}<span class="rb-chipdate">${esc(rbDate(today(), { weekday: 'long', month: 'short', day: 'numeric' }))}</span><button class="rb-circ" data-view="alerts" aria-label="Alerts">${rbIc('i-bell')}${dot ? '<span class="rb-dot"></span>' : ''}</button></header>`;
  if (!rbMine().length) {
    return `<section class="rb rb-home">${head}
<div class="rb-hero"><span class="rb-lab">Still returnable</span><p class="rb-big rb-zero">${rbMoney(0)}</p><span class="rb-lab">Your first receipt is the hardest. Scan one.</span></div>
<button class="rb-btn" data-add>${rbIc('i-scan', 's')}Scan a receipt</button>
<button class="rb-dash" data-menu-go="email-import">${rbIc('i-mail', 's')}<span class="rb-t"><b>Forward order emails</b><small>${typeof inbox !== 'undefined' && inbox.data && inbox.data.address ? esc(inbox.data.address) : 'Online orders land in your Vault'}</small></span>${rbIc('i-chev', 'chev')}</button>
<button class="rb-dash" data-add>${rbIc('i-edit', 's')}<span class="rb-t"><b>Type one in</b><small>No receipt? Add the store and date</small></span>${rbIc('i-chev', 'chev')}</button>
</section>`;
  }
  const top = open.find(i => rbDays(i) !== null && rbDays(i) >= 0) || null;
  const n = top ? rbDays(top) : null;
  const when = n === 0 ? 'Closes today' : n === 1 ? 'Closes tomorrow' : top ? `Closes ${rbDate(C.due(top), { weekday: 'long' })} · ${n} days left` : '';
  const focus = top ? `<article class="rb-focus">${rbLogo(top.retailer)}<button class="rb-t" data-open="${esc(top.id)}"><small>${esc(when)}</small><b>${esc(top.name)}</b><span>${esc(top.retailer)} · ${money(top.price)} back</span></button><button class="rb-go" data-return="${esc(top.id)}" aria-label="Start the return">${rbIc('i-arrow')}</button></article>` : '';
  const rest = open.filter(i => i !== top).slice(0, 4);
  return `<section class="rb rb-home">${head}
<div class="rb-hero"><span class="rb-lab">Still returnable</span><p class="rb-big">${rbMoney(stake)}</p>${back ? `<span class="rb-up"><i>${rbIc('i-check', 's')}</i>${money(back)} back with Returnly</span>` : `<span class="rb-lab">${open.length} return window${open.length === 1 ? '' : 's'} open</span>`}</div>
<button class="rb-pillbtn" data-v3-show>${rbIc('i-qr', 's')}Show a receipt at the store</button>
${focus || `<article class="rb-calm"><b>Nothing is due.</b><span>We’ll tell you before a return window closes.</span></article>`}
${rest.length ? `<div class="rb-sec"><h2>Due soon</h2><button class="rb-link" data-tab="returns">See all ${rbIc('i-chev', 's')}</button></div><div class="rb-card">${rest.map(i => rbRow(i, rbSub(i))).join('')}</div>` : ''}
</section>`;
}

/* ---------- Vault ---------- */
const RB_SEGS = [['all', 'All'], ['return', 'Can return'], ['warranty', 'Warranty'], ['gift', 'Gifts']];
const RB_CHIPS = {
  all: [['soon', 'Due soon', r => r.open.some(i => rbDays(i) !== null && rbDays(i) <= 7)], ['refund', 'Money back', r => r.items.some(i => i.outcome === 'refund')], ['credit', 'Store credit', r => r.items.some(i => i.outcome === 'credit')], ['store', 'In store', r => r.channel === 'store'], ['online', 'Online', r => r.channel !== 'store']],
  return: [['soon', 'Due soon', i => rbDays(i) !== null && rbDays(i) <= 7], ['refund', 'Money back', i => i.outcome === 'refund'], ['credit', 'Store credit', i => i.outcome === 'credit']],
  warranty: [['active', 'Active', i => rbWarrantyLeft(i) > 60], ['ending', 'Ending soon', i => rbWarrantyLeft(i) >= 0 && rbWarrantyLeft(i) <= 60], ['expired', 'Expired', i => rbWarrantyLeft(i) < 0]],
  gift: []
};
const rbWarrantyLeft = i => i.warrantyUntil ? C.days(i.warrantyUntil, today()) : null;
const rbMatch = (txt) => !rbQuery || txt.toLowerCase().includes(rbQuery.toLowerCase());

function rbVault() {
  if (!rbFiles) rbLoadFiles();
  const receipts = rbReceipts();
  const chips = RB_CHIPS[rbSeg], chip = chips.find(c => c[0] === rbChip);
  const top = `${rbHead('Vault', receipts.length || '', rbAvatar())}
<div class="rb-search">${rbIc('i-search', 's')}<input id="rb-search" type="search" placeholder="Search stores or items" value="${esc(rbQuery)}" autocomplete="off" aria-label="Search stores or items"><button class="rb-cam" data-add aria-label="Scan a receipt">${rbIc('i-cam', 's')}</button></div>
<div class="rb-seg" role="tablist">${RB_SEGS.map(([id, l]) => `<button role="tab" aria-selected="${rbSeg === id}" class="${rbSeg === id ? 'on' : ''}" data-v3-seg="${id}">${l}</button>`).join('')}</div>
${chips.length ? `<div class="rb-chips">${chips.map(([id, l]) => `<button class="rb-chip${rbChip === id ? ' on' : ''}" data-v3-chip="${id}" aria-pressed="${rbChip === id}">${l}</button>`).join('')}</div>` : ''}`;
  let body = '';
  if (!receipts.length) {
    body = `<div class="rb-empty"><b>Your receipts live here.</b><span>Scan one and it’s ready to show at the store, with its return date counted down.</span><button class="rb-btn" data-add>${rbIc('i-scan', 's')}Scan a receipt</button></div>`;
  } else if (rbSeg === 'all') {
    const list = receipts.filter(r => rbMatch(r.store + ' ' + r.items.map(i => i.name).join(' ')) && (!chip || chip[2](r)));
    const groups = {};
    const thisWeek = C.shift(today(), -6);
    for (const r of list) {
      const k = r.date && r.date >= thisWeek ? 'This week' : r.date ? rbDate(r.date, { month: 'long', ...(r.date.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) }) : 'Earlier';
      (groups[k] = groups[k] || []).push(r);
    }
    body = list.length ? Object.entries(groups).map(([k, rs]) => `<h3 class="rb-group">${esc(k)}</h3><div class="rb-card">${rs.map(r => {
      const first = r.open[0], pill = first ? (() => { const [c] = rbLeft(first); return [c, C.due(first) ? rbDate(C.due(first), { month: 'short', day: 'numeric' }) : 'Needs a date']; })() : r.items.some(i => ['started', 'shipped'].includes(i.status)) ? ['ok', 'On its way'] : r.items.some(i => i.status === 'received') ? ['ok', 'Refunded'] : ['g', 'Saved'];
      return `<button class="rb-row" data-v3-receipt="${esc(r.id)}">${rbLogo(r.store)}<span class="rb-t"><b>${esc(r.store || 'Receipt')}</b><small>${esc(rbDate(r.date) || 'No date')} · ${r.items.length} item${r.items.length === 1 ? '' : 's'}${r.gift ? ' · Gift' : ''}</small></span><span class="rb-r"><b class="rb-amt">${money(r.total)}</b>${rbPill(pill)}</span></button>`;
    }).join('')}</div>`).join('') : `<p class="rb-none">Nothing matches.</p>`;
  } else if (rbSeg === 'return') {
    const list = rbMine().filter(rbOpen).filter(i => rbMatch(i.name + ' ' + i.retailer) && (!chip || chip[2](i))).sort((a, b) => (rbDays(a) ?? 1e9) - (rbDays(b) ?? 1e9));
    const sum = list.filter(i => C.eligible(i, today())).reduce((n, i) => n + (Number(i.price) || 0), 0);
    body = list.length ? `<div class="rb-total"><span><small>Can still go back</small>${rbMoney(sum)}</span>${rbPill(['a', `${list.length} item${list.length === 1 ? '' : 's'}`])}</div><div class="rb-card">${list.map(i => rbRow(i, rbSub(i))).join('')}</div>` : `<p class="rb-none">Nothing can go back right now${rbChip || rbQuery ? ' that matches' : ''}.</p>`;
  } else if (rbSeg === 'warranty') {
    const list = rbMine().filter(i => i.warrantyUntil && rbMatch(i.name + ' ' + i.retailer) && (!chip || chip[2](i))).sort((a, b) => String(a.warrantyUntil).localeCompare(String(b.warrantyUntil)));
    body = list.length ? `<div class="rb-card">${list.map(i => {
      const left = rbWarrantyLeft(i), span = Math.max(1, C.days(i.warrantyUntil, i.purchased || today()) || 1), pct = Math.max(0, Math.min(100, Math.round(100 * left / span)));
      return `<button class="rb-row rb-wrow" data-v3-receipt="${esc(i.purchaseId || i.id)}">${rbLogo(i.retailer)}<span class="rb-t"><b>${esc(i.name)}</b><small>${left < 0 ? 'Ended' : 'Covered until'} ${esc(rbDate(i.warrantyUntil, { month: 'short', day: 'numeric', year: 'numeric' }))}</small><span class="rb-bar"><i class="${left < 0 ? 'x' : left <= 60 ? 'a' : ''}" style="width:${pct}%"></i></span></span></button>`;
    }).join('')}</div>` : `<div class="rb-empty"><b>Keep warranties with their receipts.</b><span>Open a receipt and add when its warranty ends. It shows up here with the cover left, so the receipt is ready when something breaks.</span></div>`;
  } else {
    const list = rbMine().filter(i => i.gift && rbMatch(i.name + ' ' + i.retailer));
    body = list.length ? `<div class="rb-card">${list.map(i => rbRow(i, `${C.due(i) ? 'Return by ' + rbDate(C.due(i), { month: 'short', day: 'numeric' }) : i.retailer}`, `data-v3-receipt="${esc(i.purchaseId || i.id)}"`)).join('')}</div><div class="rb-note">${rbIc('i-gift', 's')}<span><b>Gift receipts hide the price</b><small>Open one and tap Show at store.</small></span></div>` : `<div class="rb-empty"><b>Buying a gift?</b><span>Open its receipt and turn on “This is a gift”. It lands here, and Show at store hides the price.</span></div>`;
  }
  return `<section class="rb rb-vault">${top}${body}</section>`;
}

/* ---------- One receipt ---------- */
function rbReceiptPage() {
  if (!rbFiles) rbLoadFiles();
  const r = rbReceipts().find(x => x.id === rbReceipt);
  if (!r) { rbReceipt = ''; return rbVault(); }
  const first = r.open[0], d = first && C.due(first), n = first ? rbDays(first) : null, win = first && Number(first.window) || 0;
  const pct = n !== null && win ? Math.max(0, Math.min(1, n / win)) : 0, R = 24, circ = 2 * Math.PI * R;
  const pay = r.items.find(i => i.payment), order = r.items.find(i => i.orderNumber);
  const img = r.file && r.file.receipt;
  return `<section class="rb rb-receipt">
<header class="rb-top"><button class="rb-circ" data-tab="overview" aria-label="Back to the Vault">${rbIc('i-back')}</button><span class="rb-ttl2"><b>${esc(r.store || 'Receipt')}</b><small>${esc(rbDate(r.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}${r.channel === 'store' ? ' · In store' : ' · Online'}</small></span><span class="rb-sp"></span></header>
<div class="rb-paper"><div class="rb-ln"><b>${r.items.length} item${r.items.length === 1 ? '' : 's'}</b><span>${esc(pay ? pay.payment : '')}</span></div><hr>
${r.items.map(i => `<button class="rb-ln" data-open="${esc(i.id)}"><span>${esc(i.name)}</span><span>${r.gift ? '—' : (Number(i.price) || 0).toFixed(2)}</span></button>`).join('')}
<hr><div class="rb-ln rb-tot"><span>TOTAL</span><span>${r.gift ? 'Gift' : money(r.total)}</span></div>${order ? `<p class="rb-ord">Order ${esc(order.orderNumber)}</p>` : ''}</div>
${first && d ? `<div class="rb-card rb-dead"><span class="rb-ring"><svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="${R}" class="bg"/><circle cx="28" cy="28" r="${R}" class="fg ${n <= 2 ? 'r' : n < 7 ? 'a' : ''}" stroke-dasharray="${(circ * pct).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 28 28)"/></svg><b>${n}d</b></span><span class="rb-t"><b>Return by ${esc(rbDate(d))}</b><small>${win ? `${win}-day policy · ` : ''}${first.confirmed ? 'checked' : 'estimated'}${r.open.length > 1 ? ` · ${r.open.length} items can go back` : ''}</small></span></div>` : ''}
${img ? `<a class="rb-orig" href="${esc(img)}" target="_blank" rel="noopener">${rbIc('i-img', 's')}<span>Original receipt photo</span>${rbIc('i-chev', 'chev')}</a>` : ''}
<div class="rb-card rb-set">
<button class="rb-setrow" data-v3-gift="${esc(r.id)}" role="switch" aria-checked="${r.gift}">${rbIc('i-gift', 's')}<span class="rb-t"><b>This is a gift</b><small>Hides prices when you show it</small></span><span class="rb-tg${r.gift ? ' on' : ''}"></span></button>
${r.items.map(i => `<label class="rb-setrow">${rbIc('i-shield', 's')}<span class="rb-t"><b>Warranty ends</b><small>${esc(i.name)}</small></span><input type="date" data-v3-warranty="${esc(i.id)}" value="${esc(i.warrantyUntil || '')}" aria-label="Warranty end date for ${esc(i.name)}"></label>`).join('')}
</div>
<button class="rb-bar-btn" data-v3-pass="${esc(r.id)}">${rbIc('i-qr', 's')}Show at store</button>
</section>`;
}

/* Show at store: a bright, full-screen pass. The receipt photo when there is one (its own barcode is what the till scans),
   otherwise the order number large, the items and the total. */
function rbPass(id) {
  const r = rbReceipts().find(x => x.id === id);
  if (!r) return;
  const img = r.file && r.file.receipt, order = r.items.find(i => i.orderNumber);
  const el = document.createElement('div');
  el.className = 'rb-pass'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', `${r.store} receipt`);
  el.innerHTML = `<div class="rb-pass-in"><header><button class="rb-circ" data-v3-close aria-label="Close">${rbIc('i-x')}</button>${r.gift ? '<span class="rb-pill g">Gift receipt</span>' : ''}</header>
<div class="rb-pass-store">${rbLogo(r.store)}<b>${esc(r.store || 'Receipt')}</b><small>${esc(rbDate(r.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</small></div>
${img ? (/\.pdf($|\?)/i.test(img) ? `<a class="rb-btn" href="${esc(img)}" target="_blank" rel="noopener">Open the receipt PDF</a>` : `<img class="rb-pass-img" src="${esc(img)}" alt="${esc(r.store)} receipt">`) : order ? `<div class="rb-pass-code"><small>Order number</small><b>${esc(order.orderNumber)}</b></div>` : `<p class="rb-pass-tip">${rbIc('i-receipt', 's')}No photo of this receipt yet. Scan it once and its barcode is here next time.</p>`}
<ul class="rb-pass-items">${r.items.map(i => `<li><span>${esc(i.name)}</span>${r.gift ? '' : `<span>${money(i.price)}</span>`}</li>`).join('')}</ul>
${r.gift ? '' : `<p class="rb-pass-total">${rbMoney(r.total)}<small>Total paid${r.items.find(i => i.payment) ? ' · ' + esc(r.items.find(i => i.payment).payment) : ''}</small></p>`}
<p class="rb-pass-tip">${rbIc('i-eye', 's')}Turn your screen brightness up so the scanner can read it.</p></div>`;
  document.body.appendChild(el);
  document.body.classList.add('rb-noscroll');
  el.querySelector('[data-v3-close]').focus();
}
function rbClosePass() { document.querySelectorAll('.rb-pass').forEach(x => x.remove()); document.body.classList.remove('rb-noscroll'); }

/* ---------- Returns ---------- */
function rbReturns() {
  const mine = rbMine();
  const action = mine.filter(rbOpen).sort((a, b) => (rbDays(a) ?? 1e9) - (rbDays(b) ?? 1e9));
  const moving = mine.filter(i => ['started', 'shipped'].includes(i.status));
  const done = mine.filter(i => ['received', 'kept'].includes(i.status)).sort((a, b) => String(b.returnedOn || b.keptOn || '').localeCompare(String(a.returnedOn || a.keptOn || '')));
  const back = mine.filter(i => i.status === 'received').reduce((n, i) => n + (Number(i.received) || 0), 0);
  const waiting = moving.reduce((n, i) => n + (Number(i.price) || 0), 0);
  const stake = back + waiting + action.filter(i => C.eligible(i, today())).reduce((n, i) => n + (Number(i.price) || 0), 0);
  const week = action.filter(i => rbDays(i) !== null && rbDays(i) >= 0 && rbDays(i) <= 7).length;
  const pct = stake ? back / stake : 0, R = 66, circ = 2 * Math.PI * R;
  const list = rbRetTab === 'moving' ? moving : rbRetTab === 'done' ? done : action;
  const sub = i => rbRetTab === 'moving' ? `${i.status === 'shipped' ? 'Sent back' : 'Started'}${i.returnedOn ? ' ' + rbDate(i.returnedOn) : ''} · ${i.retailer}` : rbRetTab === 'done' ? `${i.status === 'received' ? `${money(i.received || i.price)} back` : 'Kept'} · ${i.retailer}` : rbSub(i);
  return `<section class="rb rb-returns">${rbHead('Returns', action.length || '', rbAvatar())}
<div class="rb-ringbig"><svg viewBox="0 0 150 150" aria-hidden="true"><circle cx="75" cy="75" r="${R}" class="bg"/><circle cx="75" cy="75" r="${R}" class="fg" stroke-dasharray="${(circ * pct).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 75 75)"/></svg><div><p class="rb-mid">${money(Math.round(back)).replace(/\.00$/, '')}</p><span class="rb-pill g">of ${money(Math.round(stake)).replace(/\.00$/, '')} back</span></div></div>
<div class="rb-stats"><button data-v3-rtab="action"><small>This week</small><b>${week}</b><span class="rb-bar"><i class="r" style="width:${action.length ? Math.round(100 * week / action.length) : 0}%"></i></span></button><button data-v3-rtab="moving"><small>On its way</small><b>${moving.length}</b><span class="rb-bar"><i class="b" style="width:${moving.length ? 100 : 0}%"></i></span></button><button data-v3-rtab="done"><small>Back so far</small><b>${money(Math.round(back)).replace(/\.00$/, '')}</b><span class="rb-bar"><i style="width:${Math.round(pct * 100)}%"></i></span></button></div>
<div class="rb-chips">${[['action', 'Needs action'], ['moving', 'On its way'], ['done', 'Done']].map(([id, l]) => `<button class="rb-chip${rbRetTab === id ? ' on' : ''}" data-v3-rtab="${id}" aria-pressed="${rbRetTab === id}">${l}</button>`).join('')}</div>
${list.length ? `<div class="rb-card">${list.map(i => rbRow(i, sub(i))).join('')}</div>` : `<p class="rb-none">${rbRetTab === 'action' ? 'Nothing needs you. Nice.' : rbRetTab === 'moving' ? 'Nothing on its way yet.' : 'Finished returns show up here.'}</p>`}
<div class="rb-more"><button class="rb-link" data-view="calendar">${rbIc('i-cal', 's')}Calendar</button><button class="rb-link" data-view="wallet">${rbIc('i-card', 's')}Money back</button></div>
</section>`;
}

/* ---------- The + sheet ---------- */
function rbSheet() {
  rbCloseSheet();
  const addr = typeof inbox !== 'undefined' && inbox.data && inbox.data.address;
  const opt = (attrs, icon, t, s) => `<button class="rb-opt" ${attrs}><span class="rb-oi">${rbIc(icon, 's')}</span><span class="rb-t"><b>${t}</b><small>${s}</small></span>${rbIc('i-chev', 'chev')}</button>`;
  document.body.insertAdjacentHTML('beforeend', `<div class="rb-scrim" data-v3-sheet-close></div><div class="rb-sheet" role="dialog" aria-modal="true" aria-labelledby="rb-sheet-t"><button class="rb-x" data-v3-sheet-close aria-label="Close">${rbIc('i-x', 's')}</button><h2 id="rb-sheet-t">Add a receipt</h2><p>We’ll read it and find the return deadline.</p>
${opt('data-add', 'i-scan', 'Scan a paper receipt', 'Camera · long receipts in pages')}
${opt('data-add', 'i-img', 'Upload a screenshot or PDF', 'From Photos or Files')}
${opt('data-menu-go="email-import"', 'i-mail', 'Forward an order email', addr ? esc(addr) : 'Online orders, straight to your Vault')}
${opt('data-add', 'i-edit', 'Type it in', 'No receipt? Add the store and date')}</div>`);
  document.body.classList.add('rb-noscroll');
  const f = document.querySelector('.rb-sheet .rb-opt'); if (f) f.focus();
}
function rbCloseSheet() { document.querySelectorAll('.rb-sheet,.rb-scrim').forEach(x => x.remove()); if (!document.querySelector('.rb-pass')) document.body.classList.remove('rb-noscroll'); }

/* ---------- Tab bar: Home, Vault, +, Returns, My vibe ---------- */
const rbTabFor = v => v === 'home' ? 'home' : ['overview', 'purchases', 'history', 'history-log', 'receipt'].includes(v) ? 'overview' : ['returns', 'calendar', 'wallet', 'decide'].includes(v) ? 'returns' : ['vibe', 'reminders'].includes(v) ? 'vibe' : '';
stTabs = function () {
  const bar = $('#tab-bar');
  if (!bar || bar.dataset.rebuild) return;
  bar.dataset.rebuild = '1'; bar.dataset.studio = '1';
  bar.className = 'tab-bar st-tabbar rb-tabbar';
  const t = (v, label, i, f) => `<button type="button" data-tab="${v}" aria-label="${label}">${rbIc(i, 'off-i')}${rbIc(f || i, 'on-i')}<span>${label}</span></button>`;
  bar.innerHTML = `<div class="st-bar">${t('home', 'Home', 'i-home', 'f-home')}${t('overview', 'Vault', 'i-receipt')}<button type="button" data-tab="scan" class="st-scan rb-plus" aria-label="Add a receipt">${rbIc('i-plus')}</button>${t('returns', 'Returns', 'i-undo')}${t('vibe', 'My vibe', 'i-vibe', 'f-vibe')}</div>`;
};
syncTabs = function () {
  if (!$('#tab-bar')) document.body.insertAdjacentHTML('beforeend', '<nav id="tab-bar" class="tab-bar" aria-label="Main"></nav>');
  stTabs();
  const current = rbTabFor(view);
  document.querySelectorAll('#tab-bar [data-tab]').forEach(b => { const on = b.dataset.tab === current; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
};

render = function () {
  if (view === 'purchases') view = 'overview';
  // A first-run account still gets the welcome (moments.js) before Home.
  if (view === 'home' && typeof stNeedsWelcome === 'function' && stNeedsWelcome()) view = 'welcome';
  document.body.classList.toggle('st-welcoming', view === 'welcome');
  if (!RB_VIEWS.includes(view)) { document.body.classList.remove('rb-page'); renderBeforeRebuild(); syncTabs(); return; }
  document.body.classList.add('studio', 'st-page', 'rb-page');
  if (typeof stopJourneyCamera === 'function') stopJourneyCamera();
  document.body.classList.remove('flow-active', 'home-active');
  if (typeof ensureMenuChrome === 'function') ensureMenuChrome();
  const fp = $('#flow-profile'); if (fp) fp.hidden = true;
  $('#main').innerHTML = view === 'home' ? rbHome() : view === 'returns' ? rbReturns() : view === 'receipt' ? rbReceiptPage() : rbVault();
  if (typeof syncHomeProfile === 'function') syncHomeProfile();
  syncTabs();
};
// The + in the bar opens the sheet instead of going straight to the camera. Capture phase, so it runs before home.js.
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab="scan"]');
  if (t) { e.preventDefault(); e.stopImmediatePropagation(); rbSheet(); return; }
  const s = e.target.closest('.rb-sheet [data-add], .rb-sheet [data-menu-go]');
  if (s) rbCloseSheet();
}, true);

document.addEventListener('click', e => {
  const b = e.target.closest('button,[data-v3-sheet-close]');
  if (!b) return;
  if (b.dataset.v3SheetClose !== undefined) { rbCloseSheet(); return; }
  if (b.dataset.v3Close !== undefined) { rbClosePass(); return; }
  if (b.dataset.v3Seg) { rbSeg = b.dataset.v3Seg; rbChip = ''; render(); return; }
  if (b.dataset.v3Chip) { rbChip = rbChip === b.dataset.v3Chip ? '' : b.dataset.v3Chip; render(); return; }
  if (b.dataset.v3Rtab) { rbRetTab = b.dataset.v3Rtab; render(); return; }
  if (b.dataset.v3Receipt) { rbReceipt = b.dataset.v3Receipt; view = 'receipt'; render(); window.scrollTo(0, 0); return; }
  if (b.dataset.v3Pass) { rbPass(b.dataset.v3Pass); return; }
  if (b.dataset.v3Show !== undefined) { rbSeg = 'all'; rbChip = ''; view = 'overview'; render(); window.scrollTo(0, 0); return; }
  if (b.dataset.v3Gift) {
    const r = rbReceipts().find(x => x.id === b.dataset.v3Gift);
    if (!r) return;
    const on = !r.gift;
    r.items.forEach(i => { i.gift = on; });
    save(); render(); toast(on ? 'Marked as a gift. It’s in Vault › Gifts.' : 'No longer marked as a gift.');
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { rbCloseSheet(); rbClosePass(); } });
document.addEventListener('change', e => {
  const id = e.target.dataset && e.target.dataset.v3Warranty;
  if (!id) return;
  const i = find(id); if (!i) return;
  const v = e.target.value;
  if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
  if (v) i.warrantyUntil = v; else delete i.warrantyUntil;
  save(); toast(v ? `Warranty saved. It’s in Vault › Warranty.` : 'Warranty date removed.');
});
// Search keeps the keyboard up: redraw, then put the caret back.
document.addEventListener('input', e => {
  if (e.target.id !== 'rb-search') return;
  rbQuery = e.target.value;
  const pos = e.target.selectionStart;
  render();
  const s = $('#rb-search'); if (s) { s.focus(); try { s.setSelectionRange(pos, pos); } catch {} }
});

render();
