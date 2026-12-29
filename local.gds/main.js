const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const pad = n => String(n).padStart(2, '0');

// A local integer mix spreads adjacent campaign seeds across the year.
// Never consume the simulation random stream or change the save.
export function startOffset(seed, year) {
  if (!Number.isFinite(seed)) return 0;
  let x = (seed ^ 0x474453) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  const length = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86400000;
  return ((x ^ (x >>> 16)) >>> 0) % length;
}

export function stamp(seconds, get, seed) {
  const pace = Number(get('pace')) || 1440;
  const minutes = Math.floor(Math.max(0, seconds) * 1440 / pace);
  const days = Math.floor(minutes / 1440);
  const epoch = Number(get('year')) || 2387;
  const offset = get('seeded') ? startOffset(seed, epoch) : 0;
  const date = new Date(Date.UTC(epoch, 0, 1 + days + offset));
  const year = date.getUTCFullYear(), month = date.getUTCMonth(), day = pad(date.getUTCDate());
  const short = day + ' ' + months[month];
  const label = get('format') === 'iso' ? [year, pad(month + 1), day].join('-') : short + ' ' + year;
  const time = pad(Math.floor(minutes / 60) % 24) + ':' + pad(minutes % 60);
  return { label, short, year, time, full: label + ' / ' + time, day: days + 1 };
}

function describe(row, campaign, api) {
  const vars = {...row.v};
  for (const [key, faction] of Object.entries(row.f || {})) {
    vars[key] = faction === 'player' ? campaign.playerFaction?.name || 'You' : String(faction).replaceAll('_', ' ');
  }
  const key = 'tl.ev.' + row.k + '.' + row.e;
  const fallback = [row.k, row.e].filter(Boolean).join(' / ').replaceAll('_', ' ') || 'Event';
  try {
    const text = api.t(key, vars);
    return text && !text.includes(key) && !text.includes('{') ? text : fallback;
  } catch { return fallback; }
}

// Current Steam UI only. Keep the original text so switching off is reversible.
export function vanilla(root, format) {
  const edits = new Map();
  function put(node, text) {
    if (!node || node.childElementCount) return;
    const old = edits.get(node);
    if (!old || old.applied !== node.textContent) {
      edits.set(node, {original:node.textContent, title:node.getAttribute('title')});
    }
    edits.get(node).applied = text;
    if (node.textContent !== text) node.textContent = text;
  }
  function date(node, seconds, year = false) {
    if (!node || !Number.isFinite(seconds) || seconds < 0 || node.childElementCount) return;
    const d = format(seconds);
    put(node, d.short + (year ? ' ' + d.year : ''));
    node.setAttribute('title', d.full + ' GDS');
  }
  function undo(node) {
    const old = edits.get(node);
    if (old && node.isConnected) {
      if (node.textContent === old.applied) node.textContent = old.original;
      if (old.title === null) node.removeAttribute('title');
      else node.setAttribute('title', old.title);
    }
    edits.delete(node);
  }
  function restore() {
    for (const node of edits.keys()) undo(node);
  }
  function scan() {
    for (const node of edits.keys()) if (!node.isConnected) edits.delete(node);
    for (const tl of root.querySelectorAll('.tl')) {
      const axis = tl.querySelector('.tl-axis');
      const end = Number(axis?.getAttribute('aria-valuemax'));
      if (!(end > 0 && Number.isFinite(end))) continue;
      const ticks = tl.querySelectorAll('.tl-ticks > i');
      const rows = tl.querySelectorAll('.tl-list > .tl-row');
      if (ticks.length !== rows.length) continue;
      // The game rounds marker positions to 0.01 percent. Skip ambiguous seconds.
      rows.forEach((row, i) => {
        const left = ticks[i].style.left;
        if (!left.endsWith('%')) return;
        const pos = parseFloat(left) * end / 100;
        const lo = Math.ceil(pos - end / 20000 - 1e-7);
        const hi = Math.floor(pos + end / 20000 + 1e-7);
        const node = row.querySelector('time');
        if (lo >= 0 && lo <= hi && format(lo).label === format(hi).label) {
          date(node, lo, true);
          if (node && hi !== lo) node.setAttribute('title', format(lo).label + ' GDS');
        } else undo(node);
      });
      const selected = axis.getAttribute('aria-valuenow');
      if (selected !== null && Number.isFinite(+selected)) {
        const read = tl.querySelector('.tl-read');
        if (read) {
          const current = Array.from(rows).findIndex(row => row.classList.contains('is-on'));
          const count = current < 0 ? '' : ' (' + (current + 1) + '/' + rows.length + ')';
          put(read, format(+selected).full + ' GDS' + count);
        }
        date(tl.querySelector('.tl-row.is-on time'), +selected, true);
      }
      const scale = tl.querySelectorAll('.tl-scale > span');
      date(scale[0], 0, true);
      date(scale[1], end, true);
    }
    for (const row of root.querySelectorAll('.crp-tr[data-colrep], .pa-news__r[data-k^="pa-news-e-"]')) {
      const report = row.getAttribute('data-colrep');
      const match = report ? /[|]([0-9.]+)$/.exec(report) : /^pa-news-e-([0-9.]+)-/.exec(row.getAttribute('data-k'));
      if (match) date(row.querySelector(report ? 'span' : 'small'), Number(match[1]));
    }
  }
  return {scan, restore};
}

export default function setup(api) {
  const get = api.settings.get;
  const format = t => stamp(t, get, campaign?.seed);
  let campaign, page = 0, timer;
  function adopt(c) {
    if (c !== campaign) page = 0;
    campaign = c;
  }
  api.registerSystem({
    name:'calendar', campaignInit:adopt, campaignLoaded:adopt, campaignUpdate:adopt,
    init(game) { if (game?.campaign) adopt(game.campaign); }
  });
  const journal = api.ui.window({
    id:api.id + ':history', title:'Campaign history / GDS', width:440, every:2,
    render({esc}) {
      const source = campaign?.timeline?.rows;
      const rows = Array.isArray(source) ? source.filter(r => Number.isFinite(r?.t)).reverse().sort((a,b) => b.t-a.t) : [];
      if (!rows.length) return '<p>No dated events available yet.</p>';
      const last = Math.ceil(rows.length / 6) - 1;
      page = Math.min(page, last);
      const nav = (page ? '<button data-do="newer">Newer</button> ' : '') +
        (page + 1) + ' / ' + (last + 1) + (page < last ? ' <button data-do="older">Older</button>' : '');
      return '<p>' + nav + '</p>' + rows.slice(page*6, page*6+6).map(r =>
        '<p><b>' + format(r.t).full + '</b><br>' + esc(describe(r, campaign, api)) + '</p>').join('');
    },
    onAct(name) { page = Math.max(0, page + (name === 'older' ? 1 : -1)); }
  });
  const history = () => { page = 0; journal.open(); };
  let button, switching = false, narrowAt;
  // Measure without the date so removing it cannot trigger a retry loop.
  function availableSpace(bar) {
    const resources = bar.querySelector('#res');
    const crumbs = bar.querySelector('#crumbs');
    return [bar.clientWidth, bar.scrollWidth, resources?.clientWidth,
      resources?.scrollWidth, crumbs?.clientWidth].join('/');
  }
  const panel = api.ui.panel({
    id:api.id + ':clock', title:'Galactic Dating System', width:254, every:0.25, open:get('panel') && !get('dock'),
    render() {
      if (!Number.isFinite(campaign?.time)) return '<p>Waiting for campaign clock</p>';
      const d = format(campaign.time);
      return '<button data-do="history">' + d.full + '</button> <small>GDS Day ' + d.day + '</small>';
    },
    onAct(name) { if (name === 'history') history(); },
    onClose() { if (!switching && !button && get('panel')) api.settings.set('panel', false); }
  });
  function syncClock() {
    const show = get('panel') && Number.isFinite(campaign?.time);
    const speed = show && get('dock') &&
      document.querySelector('#topbar > #speed.ui-speed');
    const bar = speed?.parentElement;
    const left = get('side') !== 'right';
    if (!bar || (left ? button?.nextElementSibling : button?.previousElementSibling) !== speed) {
      button?.remove();
      button = null;
    }
    if (bar && bar.clientWidth > 0 && (button || !narrowAt || availableSpace(bar) !== narrowAt)) {
      const d = format(campaign.time);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.id = 'local-gds-clock';
        button.className = 'ui-btn ui-btn--ghost';
        button.style.cssText = 'flex:none;white-space:pre;min-height:0;height:28px;padding:0 6px;font:600 11px/12px var(--font-mono);color:var(--accent);text-align:center';
        button.addEventListener('click', history);
        if (left) {
          button.style.marginRight = 'var(--sp-2)';
          speed.before(button);
        } else speed.after(button);
      }
      const label = d.label + '\n' + d.time + ' GDS';
      if (button.textContent !== label) {
        button.textContent = label;
        button.title = 'Open campaign history / Day ' + d.day;
        button.setAttribute('aria-label', 'Open campaign history, ' + d.full);
      }
      const res = bar.querySelector('#res');
      if (bar.scrollWidth > bar.clientWidth + 1 || (res && res.scrollWidth > res.clientWidth + 1)) {
        button.remove();
        button = null;
        narrowAt = availableSpace(bar);
      } else narrowAt = undefined;
    }
    switching = true;
    try {
      if (show && !button && !panel.isOpen) panel.open();
      if ((!show || button) && panel.isOpen) panel.close();
    } finally { switching = false; }
  }
  if (typeof document !== 'undefined') setInterval(syncClock, 250);
  const native = typeof document !== 'undefined' && vanilla(document, format);
  function configure() {
    clearInterval(timer);
    if (!native) return;
    native.restore();
    if (get('native')) timer = setInterval(() => {
      try { native.scan(); }
      catch (err) { clearInterval(timer); native.restore(); api.warn('GDS vanilla labels paused', err); }
    }, 500);
  }
  configure();
  api.settings.onChange(key => {
    if (typeof document !== 'undefined') { narrowAt = undefined; syncClock(); }
    configure();
    panel.refresh();
    if (journal.isOpen) journal.refresh();
  });
}


