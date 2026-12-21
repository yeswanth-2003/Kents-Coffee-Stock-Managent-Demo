import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const api = async (url, method = 'GET', body) => {
  const r = await fetch('/api' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error);
  return d;
};
const fmt = d => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'No expiry';

function App() {
  const [data, setData] = useState();
  const [tab, setTab] = useState('Dashboard');
  const [msg, setMsg] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const load = async () => {
    for (let attempt = 0; attempt < 7; attempt++) {
      try {
        setData(await api('/data'));
        setMsg('');
        return;
      } catch {
        if (attempt === 6) {
          setMsg('The server is still unavailable. Please refresh in a moment.');
          return;
        }
        setMsg('Waking up the server… this may take up to a minute on the free tier.');
        await new Promise(resolve => setTimeout(resolve, Math.min(2000 * 2 ** attempt, 10000)));
      }
    }
  };
  useEffect(() => { load(); }, []);
  if (!data) return <p className="msg">{msg || 'Loading stock…'}</p>;

  const { today, settings } = data;
  const days = d => (new Date(d) - new Date(today)) / 864e5;
  const items = data.products.filter(p => !p.archived).map(p => {
    const all = p.batches.filter(b => b.qty > 0);
    const live = all.filter(b => !b.expiry || b.expiry >= today).sort((a, b) => String(a.expiry).localeCompare(String(b.expiry)));
    return { ...p, live, expired: all.filter(b => b.expiry && b.expiry < today), total: live.reduce((s, b) => s + b.qty, 0) };
  }).sort((a, b) => (a.live[0]?.expiry || '9999').localeCompare(b.live[0]?.expiry || '9999'));
  const low = items.filter(p => p.total < p.lowLimit);
  const soon = items.flatMap(p => p.live.filter(b => b.expiry && days(b.expiry) <= settings.expiryDays).map(b => ({ ...b, name: p.name })));
  const expired = items.flatMap(p => p.expired.map(b => ({ ...b, name: p.name })));

  const run = async (e, url, method, body, done) => {
    e.preventDefault();
    const form = e.currentTarget;
    try { await api(url, method, body); setMsg(done); form.reset?.(); await load(); }
    catch (err) { setMsg(err.message); }
  };
  const Alerts = ({ title, rows, text }) => <section className="list-section"><h2>{title} ({rows.length})</h2>
    {rows.length ? <ul>{rows.map(r => <li key={r._id}><b>{r.name}</b><span>{text(r)}</span></li>)}</ul> : <p>Nothing here.</p>}</section>;

  return <>
    <header><h1>KENTS Coffee</h1><p>Low acid coffee, stock desk</p>
      <button className="menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={menuOpen} aria-controls="primary-navigation" onClick={() => setMenuOpen(open => !open)}>
        <span></span><span></span><span></span>
      </button>
      <nav id="primary-navigation" className={menuOpen ? 'open' : ''}>{['Dashboard', 'Add stock', 'Record sale', 'Settings'].map(t =>
        <button key={t} className={t === tab ? 'on' : ''} onClick={() => { setTab(t); setMsg(''); setMenuOpen(false); }}>{t}</button>)}</nav></header>
    <main>
      {msg && <p className="msg" role="status">{msg}</p>}
      {tab === 'Dashboard' && <>
        <section className="scroll"><h2>All stock</h2><table className="stock-desktop">
          <thead><tr><th>Product</th><th>Total</th><th>Send first</th><th>In that batch</th></tr></thead>
          <tbody>{items.map(p => <tr key={p._id}><td data-label="Product">{p.name} {p.size}</td>
            <td data-label="Total" className={p.total < p.lowLimit ? 'bad' : ''}>{p.total}</td>
            <td data-label="Send first" className={p.live[0]?.expiry && days(p.live[0].expiry) <= settings.expiryDays ? 'bad' : ''}>{p.live[0] ? fmt(p.live[0].expiry) : 'Out of stock'}</td>
            <td data-label="In that batch">{p.live[0]?.qty ?? 0}</td></tr>)}</tbody></table>
          <div className="stock-mobile">{items.map(p => <details className="stock-item" key={p._id}>
            <summary><span>{p.name} {p.size}</span><b className={p.total < p.lowLimit ? 'bad' : ''}>{p.total} left</b></summary>
            <div className="stock-item-details">
              <div><b>Send first</b><span>{p.live[0] ? fmt(p.live[0].expiry) : 'Out of stock'}</span></div>
              <div><b>In that batch</b><span>{p.live[0]?.qty ?? 0}</span></div>
            </div>
          </details>)}</div>
        </section>
        <div className="grid">
          <Alerts title="Low stock" rows={low} text={p => `${p.total} left`} />
          <Alerts title={`Expiring in ${settings.expiryDays} days`} rows={soon} text={b => `${b.qty} units, ${fmt(b.expiry)}`} />
          <Alerts title="Expired" rows={expired} text={b => `${b.qty} units, ${fmt(b.expiry)}`} />
        </div>
      </>}
      {tab === 'Add stock' && <StockForm items={items} today={today} run={run} />}
      {tab === 'Record sale' && <>
        <SaleForm items={items} run={run} />
        <section className="list-section"><h2>Recent sales</h2><ul>{data.sales.map(s => <li key={s._id}><b>{s.product}</b><span>{s.qty} units, {fmt(s.expiry)}</span></li>)}</ul></section>
      </>}
      {tab === 'Settings' && <Settings products={data.products} settings={settings} run={run} />}
    </main>
  </>;
}

const ProductSelect = ({ items, value, onChange }) => <label>Product
  <select required value={value} onChange={e => onChange(e.target.value)}><option value="">Choose a product</option>
    {items.map(p => <option key={p._id} value={p._id}>{p.name} {p.size}</option>)}</select></label>;

function StockForm({ items, today, run }) {
  const [id, setId] = useState('');
  const p = items.find(x => x._id === id);
  return <form onSubmit={e => run(e, `/products/${id}/stock`, 'POST', Object.fromEntries(new FormData(e.currentTarget)), 'Stock added.')}>
    <ProductSelect items={items} value={id} onChange={setId} />
    <label>Quantity<input name="qty" type="number" min="1" required /></label>
    {p?.hasExpiry !== false && <label>Expiry date<input name="expiry" type="date" min={today} required /></label>}
    <button>Add stock</button></form>;
}

function SaleForm({ items, run }) {
  const [id, setId] = useState('');
  const [chosen, setChosen] = useState('');
  const live = items.find(x => x._id === id)?.live || [];
  const batch = live.find(b => b._id === chosen) || live[0];
  return <form onSubmit={e => run(e, `/products/${id}/sale`, 'POST', { batchId: batch?._id, qty: e.currentTarget.qty.value }, 'Sale recorded.')}>
    <ProductSelect items={items} value={id} onChange={v => { setId(v); setChosen(''); }} />
    <label>Batch expiry<select required value={batch?._id || ''} onChange={e => setChosen(e.target.value)}>
      {live.map(b => <option key={b._id} value={b._id}>{fmt(b.expiry)} ({b.qty} left)</option>)}</select></label>
    {batch && batch !== live[0] && <p className="bad">An earlier batch ({fmt(live[0].expiry)}) should go first.</p>}
    <label>Quantity<input name="qty" type="number" min="1" max={batch?.qty} required /></label>
    <button disabled={!batch}>Record sale</button></form>;
}

function Settings({ products, settings, run }) {
  const values = e => { const f = e.currentTarget; return { name: f.elements.namedItem('name').value, category: f.category.value,
    size: f.size.value, lowLimit: Number(f.lowLimit.value), hasExpiry: f.hasExpiry.checked }; };
  const fields = p => <>
    <label>Name<input name="name" defaultValue={p.name} required /></label>
    <label>Category<select name="category" defaultValue={p.category}>{['Instant', 'Ground', 'Beans', 'Accessory'].map(c => <option key={c}>{c}</option>)}</select></label>
    <label>Pack size<input name="size" defaultValue={p.size} /></label>
    <label>Low stock limit<input name="lowLimit" type="number" min="0" defaultValue={p.lowLimit ?? 15} required /></label>
    <label className="check"><input name="hasExpiry" type="checkbox" defaultChecked={p.hasExpiry ?? true} />Has an expiry date</label></>;
  return <>
    <form onSubmit={e => run(e, '/settings', 'PUT', { expiryDays: Number(e.currentTarget.days.value) }, 'Alert window saved.')}>
      <label>Expiry alert window (days)<input name="days" type="number" min="1" defaultValue={settings.expiryDays} /></label><button>Save window</button></form>
    <h2>Add product</h2>
    <form onSubmit={e => run(e, '/products', 'POST', values(e), 'Product added.')}>{fields({})}<button>Add product</button></form>
    <h2>Edit products</h2>
    {products.map(p => <details key={p._id}><summary>{p.name} {p.size}{p.archived && ' (archived)'}</summary>
      <form onSubmit={e => run(e, `/products/${p._id}`, 'PUT', values(e), 'Product saved.')}>{fields(p)}<button>Save product</button>
        <button type="button" onClick={e => run(e, `/products/${p._id}`, 'PUT', { archived: !p.archived }, p.archived ? 'Product restored.' : 'Product archived.')}>{p.archived ? 'Restore' : 'Archive'}</button></form></details>)}
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
