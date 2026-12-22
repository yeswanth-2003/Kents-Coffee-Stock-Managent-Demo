import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import { fileURLToPath } from 'node:url';

const Product = mongoose.model('Product', new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  category: String,
  size: String,
  lowLimit: { type: Number, default: 15, min: 0 },
  hasExpiry: { type: Boolean, default: true },
  archived: { type: Boolean, default: false },
  batches: [{ expiry: String, qty: { type: Number, min: 0 } }],
}));
const Setting = mongoose.model('Setting', new mongoose.Schema({ expiryDays: { type: Number, default: 30, min: 1 } }));
const Sale = mongoose.model('Sale', new mongoose.Schema(
  { product: String, expiry: String, qty: Number }, { timestamps: true }));

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const fail = (res, msg) => res.status(400).json({ error: msg });
const isQty = n => Number.isInteger(n) && n > 0;
const pick = b => Object.fromEntries(['name', 'category', 'size', 'lowLimit', 'hasExpiry', 'archived']
  .filter(k => b[k] !== undefined).map(k => [k, b[k]]));

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.get('/health', (req, res) => res.status(200).send('OK'));
app.get('/api/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({ status: connected ? 'ok' : 'unavailable' });
});
app.use((req, res, next) => {
  const ownerIp = process.env.OWNER_IP?.trim();
  if (req.method === 'GET' && req.path === '/' && req.ip !== ownerIp) {
    console.log(JSON.stringify({ event: 'website_visit', timestamp: new Date().toISOString(), ip: req.ip }));
  }
  next();
});
app.use(express.static(fileURLToPath(new URL('../client/dist', import.meta.url))));

app.get('/api/data', async (req, res) => {
  const [storedSettings, products, sales] = await Promise.all([
    Setting.findOne(),
    Product.find().sort('name'),
    Sale.find().sort('-createdAt').limit(10),
  ]);
  const settings = storedSettings || await Setting.create({});
  res.json({ today: today(), settings, products, sales });
});
app.post('/api/products', async (req, res) => res.json(await Product.create(pick(req.body))));
app.put('/api/products/:id', async (req, res) =>
  res.json(await Product.findByIdAndUpdate(req.params.id, pick(req.body), { runValidators: true })));
app.put('/api/settings', async (req, res) =>
  res.json(await Setting.findOneAndUpdate({}, { expiryDays: req.body.expiryDays }, { upsert: true, runValidators: true })));

app.post('/api/products/:id/stock', async (req, res) => {
  const p = await Product.findById(req.params.id);
  const qty = Number(req.body.qty);
  if (!p || !isQty(qty)) return fail(res, 'Choose a product and a whole quantity above 0.');
  const expiry = p.hasExpiry ? req.body.expiry : null;
  if (p.hasExpiry && !(expiry >= today())) return fail(res, 'Enter an expiry date that has not passed.');
  const batch = p.batches.find(b => b.expiry === expiry);
  if (batch) batch.qty += qty; else p.batches.push({ expiry, qty });
  await p.save();
  res.json(p);
});

app.post('/api/products/:id/sale', async (req, res) => {
  const qty = Number(req.body.qty);
  const p = await Product.findById(req.params.id);
  const batch = p?.batches.id(req.body.batchId);
  if (!batch || !isQty(qty)) return fail(res, 'Choose a batch and a whole quantity above 0.');
  // Single atomic update, so two sales at once cannot oversell a batch
  const r = await Product.updateOne({ _id: p._id, batches: { $elemMatch: {
    _id: batch._id, qty: { $gte: qty }, $or: [{ expiry: null }, { expiry: { $gte: today() } }] } } },
    { $inc: { 'batches.$.qty': -qty } });
  if (!r.modifiedCount) return fail(res, 'That batch is expired or does not have enough stock.');
  await Sale.create({ product: p.name, expiry: batch.expiry, qty });
  res.json({ ok: true });
});

app.use((err, req, res, next) => fail(res, err.message));

await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/kents');
app.listen(process.env.PORT || 4000, () => console.log('Open http://localhost:' + (process.env.PORT || 4000)));
