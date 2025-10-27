const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
require('dotenv').config();
const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cors());
const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.DATABASE_URL;
if (!MONGODB_URI) {
  console.error('MONGODB_URI (or MONGO_URI / DATABASE_URL) environment variable is required.');
  console.error('Set it to your MongoDB Atlas connection string.');
  process.exit(1);
}
mongoose.set('strictQuery', true);
mongoose.connect(MONGODB_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
}).then(() => {
  console.log('Connected to MongoDB');
}).catch(err => {
  console.error('MongoDB connection error:', err);
  process.exit(1);
});
const employeeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  position: { type: String, trim: true, default: '' },
  location: { type: String, trim: true, default: '' },
  salary: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });

const Employee = mongoose.model('Employee', employeeSchema);
app.get('/employeelist', async (req, res) => {
  try {
    const employees = await Employee.find().sort({ createdAt: -1 }).lean();
    res.json(employees);
  } catch (err) {
    console.error('GET /employeelist error:', err);
    res.status(500).json({ error: 'Failed to fetch employees' });
  }
});
app.get('/employeelist/:id', async (req, res) => {
  try {
    const emp = await Employee.findById(req.params.id).lean();
    if (!emp) return res.status(404).json({ error: 'Employee not found' });
    res.json(emp);
  } catch (err) {
    console.error('GET /employeelist/:id error:', err);
    // invalid ObjectId yields CastError: handle that as 400
    if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid id' });
    res.status(500).json({ error: 'Failed to fetch employee' });
  }
});
app.post('/employeelist', async (req, res) => {
  try {
    const { name, position, location, salary } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    const emp = new Employee({
      name: name.trim(),
      position: position ? String(position).trim() : '',
      location: location ? String(location).trim() : '',
      salary: salary ? Number(salary) : 0
    });
    const saved = await emp.save();
    res.status(201).json(saved);
  } catch (err) {
    console.error('POST /employeelist error:', err);
    res.status(500).json({ error: 'Failed to create employee' });
  }
});
app.put('/employeelist', async (req, res) => {
  try {
    const { _id, name, position, location, salary } = req.body;
    if (!_id) return res.status(400).json({ error: '_id is required to update employee' });
    const update = {};
    if (typeof name !== 'undefined') update.name = String(name).trim();
    if (typeof position !== 'undefined') update.position = String(position).trim();
    if (typeof location !== 'undefined') update.location = String(location).trim();
    if (typeof salary !== 'undefined') update.salary = Number(salary);

    const updated = await Employee.findByIdAndUpdate(_id, update, { new: true, runValidators: true }).lean();
    if (!updated) return res.status(404).json({ error: 'Employee not found' });
    res.json(updated);
  } catch (err) {
    console.error('PUT /employeelist error:', err);
    if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid id' });
    res.status(500).json({ error: 'Failed to update employee' });
  }
});
app.delete('/employeelist/:id', async (req, res) => {
  try {
    const del = await Employee.findByIdAndDelete(req.params.id).lean();
    if (!del) return res.status(404).json({ error: 'Employee not found' });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /employeelist/:id error:', err);
    if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid id' });
    res.status(500).json({ error: 'Failed to delete employee' });
  }
});
const possibleClientPaths = [
  path.join(__dirname, 'dist'),
  path.join(__dirname, 'frontend'),
  path.join(__dirname, 'build'),
  path.join(__dirname, 'public'),
  path.join(__dirname, 'dist', 'frontend')
];

let servedPath = null;
for (const p of possibleClientPaths) {
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) {
    servedPath = p;
    break;
  }
}

if (servedPath) {
  console.log('Serving static frontend from:', servedPath);
  app.use(express.static(servedPath, { maxAge: '1d' }));
  app.get('*', (req, res) => {
    const indexHtml = path.join(servedPath, 'index.html');
    if (fs.existsSync(indexHtml)) return res.sendFile(indexHtml);
    res.status(404).send('Not Found');
  });
} else {
  app.get('/', (req, res) => {
    res.send('Backend server is running. No frontend build found to serve.');
  });
}
const PORT = process.env.PORT || 8080;
const server = app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});
process.on('SIGINT', async () => {
  console.log('SIGINT received, closing server and MongoDB connection');
  server.close();
  try {
    await mongoose.disconnect();
    console.log('MongoDB disconnected');
  } catch (err) {
    console.error('Error during MongoDB disconnect', err);
  }
  process.exit(0);
});
module.exports = { app, server, Employee };