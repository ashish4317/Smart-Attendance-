'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const Database = require('better-sqlite3');
const bcrypt = require('bcrypt');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');

const app = express();
const db = new Database(path.join(__dirname, 'attendance.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('Super Admin','HR/Admin','Employee')),
  employee_id TEXT UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  designation TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active','Inactive')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  work_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Present','Absent','Half Day','Leave','Holiday','Weekly Off','Late')),
  check_in TEXT NOT NULL DEFAULT '',
  check_out TEXT NOT NULL DEFAULT '',
  remarks TEXT NOT NULL DEFAULT '',
  UNIQUE(employee_id, work_date)
);
`);

const isProd = process.env.NODE_ENV === 'production';
if (isProd && !process.env.SESSION_SECRET) throw new Error('SESSION_SECRET is required in production.');
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(48).toString('hex');

app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://cdn.tailwindcss.com", "https://cdn.jsdelivr.net", "https://cdnjs.cloudflare.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com", "data:"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"]
    }
  }
}));
app.use(express.json({limit:'1mb'}));
app.use(session({
  name: 'attendance.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: __dirname }),
  cookie: { httpOnly:true, secure:isProd, sameSite:'strict', maxAge: 8*60*60*1000 }
}));

// Reject cross-site state-changing requests. SameSite cookies are an additional layer.
app.use('/api', (req,res,next) => {
  if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
    const origin = req.get('origin');
    if (origin) {
      const expected = `${req.protocol}://${req.get('host')}`;
      if (origin !== expected) return res.status(403).json({error:'Invalid request origin'});
    }
  }
  next();
});

const loginLimiter = rateLimit({
  windowMs: 15*60*1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders:false,
  message:{error:'Too many sign-in attempts. Please try again later.'}
});
const emailSchema = z.string().email().max(254);
const passwordSchema = z.string().min(12).max(200);
function requireAuth(req,res,next) {
  if (!req.session.user) return res.status(401).json({error:'Sign in required'});
  next();
}
function requireRole(...roles) {
  return (req,res,next) => {
    if (!req.session.user || !roles.includes(req.session.user.role))
      return res.status(403).json({error:'Permission denied'});
    next();
  };
}
function safeUser(row) {
  return {id:row.id,email:row.email,role:row.role,employeeId:row.employee_id};
}

app.post('/api/auth/login', loginLimiter, async (req,res) => {
  const parsed = z.object({email:emailSchema,password:z.string().min(1).max(200)}).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Enter a valid email and password'});
  const row = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(parsed.data.email);
  const ok = row ? await bcrypt.compare(parsed.data.password,row.password_hash) : await bcrypt.compare(parsed.data.password, '$2b$12$C6UzMDM.H6dfI/f/IKcEe.3j9b7qYv7nWq8J3v6x0V0v0v0v0v0v0'); // timing equalization fallback
  if (!row || !ok) return res.status(401).json({error:'Incorrect email or password'});
  req.session.regenerate(err => {
    if (err) return res.status(500).json({error:'Could not create session'});
    req.session.user = safeUser(row);
    req.session.save(e => e ? res.status(500).json({error:'Could not save session'}) : res.json({user:req.session.user}));
  });
});
app.get('/api/auth/me', requireAuth, (req,res) => res.json({user:req.session.user}));
app.post('/api/auth/logout', requireAuth, (req,res) => {
  req.session.destroy(() => res.clearCookie('attendance.sid',{httpOnly:true,sameSite:'strict',secure:isProd}).json({ok:true}));
});

// Only a logged-in Super Admin can provision accounts. No public registration route exists.
app.post('/api/admin/users', requireAuth, requireRole('Super Admin'), async (req,res) => {
  const schema = z.object({
    email:emailSchema,
    password:passwordSchema,
    role:z.enum(['Super Admin','HR/Admin','Employee']),
    employeeId:z.string().max(40).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Invalid user details; passwords must be at least 12 characters'});
  try {
    const hash = await bcrypt.hash(parsed.data.password, 12);
    const result = db.prepare('INSERT INTO users(email,password_hash,role,employee_id) VALUES(?,?,?,?)')
      .run(parsed.data.email,hash,parsed.data.role,parsed.data.employeeId || null);
    res.status(201).json({user:{id:result.lastInsertRowid,email:parsed.data.email,role:parsed.data.role,employeeId:parsed.data.employeeId || null}});
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({error:'Email or employee ID already exists'});
    res.status(500).json({error:'Could not create account'});
  }
});

app.get('/api/employees', requireAuth, requireRole('Super Admin','HR/Admin'), (req,res) => {
  res.json(db.prepare('SELECT id,name,email,phone,department,designation,status,created_at FROM employees ORDER BY name').all());
});
app.post('/api/employees', requireAuth, requireRole('Super Admin','HR/Admin'), (req,res) => {
  const schema=z.object({id:z.string().min(1).max(40),name:z.string().min(1).max(120),email:emailSchema,phone:z.string().max(30).default(''),department:z.string().max(100).default(''),designation:z.string().max(100).default('')});
  const p=schema.safeParse(req.body);
  if(!p.success) return res.status(400).json({error:'Invalid employee details'});
  try {
    db.prepare('INSERT INTO employees(id,name,email,phone,department,designation) VALUES(@id,@name,@email,@phone,@department,@designation)').run(p.data);
    res.status(201).json({ok:true});
  } catch(e) {
    if(String(e.code).startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({error:'Employee ID or email already exists'});
    res.status(500).json({error:'Could not save employee'});
  }
});
app.patch('/api/employees/:id/status', requireAuth, requireRole('Super Admin','HR/Admin'), (req,res) => {
  const p=z.object({status:z.enum(['Active','Inactive'])}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:'Invalid status'});
  const result=db.prepare('UPDATE employees SET status=? WHERE id=?').run(p.data.status,req.params.id);
  if(!result.changes) return res.status(404).json({error:'Employee not found'});
  if(p.data.status==='Inactive') db.prepare('UPDATE users SET active=0 WHERE employee_id=?').run(req.params.id);
  res.json({ok:true});
});

app.get('/api/attendance', requireAuth, requireRole('Super Admin','HR/Admin'), (req,res) => {
  const q=z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/).safeParse(req.query.month);
  if(!q.success) return res.status(400).json({error:'Provide month as YYYY-MM or date as YYYY-MM-DD'});
  const rows=db.prepare('SELECT * FROM attendance WHERE work_date LIKE ? ORDER BY work_date,employee_id').all(q.data.slice(0,7)+'%');
  res.json(rows);
});
app.put('/api/attendance', requireAuth, requireRole('Super Admin','HR/Admin'), (req,res) => {
  const p=z.object({
    employeeId:z.string().min(1).max(40),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status:z.enum(['Present','Absent','Half Day','Leave','Holiday','Weekly Off','Late']),
    checkIn:z.string().regex(/^$|^(?:[01]\d|2[0-3]):[0-5]\d$/).default(''),
    checkOut:z.string().regex(/^$|^(?:[01]\d|2[0-3]):[0-5]\d$/).default(''),
    remarks:z.string().max(500).default('')
  }).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:'Invalid attendance record'});
  try {
    db.prepare(`INSERT INTO attendance(employee_id,work_date,status,check_in,check_out,remarks)
      VALUES(@employeeId,@date,@status,@checkIn,@checkOut,@remarks)
      ON CONFLICT(employee_id,work_date) DO UPDATE SET status=excluded.status,check_in=excluded.check_in,check_out=excluded.check_out,remarks=excluded.remarks`).run(p.data);
    res.json({ok:true});
  } catch(e) { res.status(404).json({error:'Employee not found'}); }
});

app.use(express.static(path.join(__dirname,'..','public'),{index:'index.html',maxAge:isProd?'1h':0}));
app.use((err,req,res,next)=>{ console.error(err); res.status(500).json({error:'Internal server error'}); });
const port=Number(process.env.PORT || 3000);
app.listen(port,()=>console.log(`Attendance app listening on http://localhost:${port}`));
