// Existing application UI logic (separated from index.html).
tailwind.config = {
  darkMode: 'class',
  theme: { extend: {
    fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
    colors: { navy: {
      50:'#f0f4f8',100:'#d9e2ec',200:'#bcccdc',300:'#9fb3c8',400:'#829ab1',
      500:'#627d98',600:'#486581',700:'#334e68',800:'#1e3a5f',900:'#0f2544',950:'#09182e'
    }}
  }}
};

// IMPORTANT: this is the extracted legacy application logic.
// It still contains a browser-local data model. Do not deploy this UI as a
// production HR system until every db read/write is migrated to authenticated API calls.
const DB_KEY = 'smart_attend_ems_db_v2';
    const SESSION_KEY = 'smart_attend_session_v2';
    const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Emergency Leave', 'Unpaid Leave', 'Other Leave'];
    const ALL_STATUSES = ['Present', 'Absent', 'Half Day', 'Leave', 'Holiday', 'Weekly Off', 'Late'];
    const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const STATUS_STYLE = {
      'Present':    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      'Absent':     'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      'Late':       'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
      'Half Day':   'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
      'Leave':      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      'Holiday':    'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
      'Weekly Off': 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
    };

    // ---------- IST Date/Time Helpers ----------
    function nowIST() {
      // Build a date from IST wall-clock parts in UTC so the calendar date does
      // not depend on the timezone configured on the visitor's device.
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit',
        day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(new Date());
      const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
      return new Date(Date.UTC(
        Number(values.year), Number(values.month) - 1, Number(values.day),
        Number(values.hour), Number(values.minute), Number(values.second)
      ));
    }
    function formatDateStr(d) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    function getTodayIST() { return formatDateStr(nowIST()); }
    function getTimestampIST() {
      return new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' IST';
    }
    function calcHours(inT, outT) {
      if (!inT || !outT) return { total: 0, overtime: 0 };
      const [h1, m1] = inT.split(':').map(Number);
      const [h2, m2] = outT.split(':').map(Number);
      let mins = (h2 * 60 + m2) - (h1 * 60 + m1);
      // A checkout earlier than check-in is treated as the following day.
      if (mins < 0) mins += 24 * 60;
      const total = +(mins / 60).toFixed(2);
      const std = Number(db.Settings.fullDayHours || 8);
      const overtime = total > std ? +(total - std).toFixed(2) : 0;
      return { total, overtime };
    }
    function daysBetween(s, e) {
      // Parse YYYY-MM-DD as UTC calendar dates to avoid DST/local-time drift.
      const parse = value => {
        const match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(value || '');
        if (!match) return NaN;
        const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
        const timestamp = Date.UTC(year, month - 1, day);
        const check = new Date(timestamp);
        return check.getUTCFullYear() === year &&
          check.getUTCMonth() === month - 1 && check.getUTCDate() === day
          ? timestamp : NaN;
      };
      const d1 = parse(s), d2 = parse(e);
      return !Number.isFinite(d1) || !Number.isFinite(d2) || d2 < d1
        ? 0 : Math.round((d2 - d1) / 86400000) + 1;
    }
    function getInitials(name) { return (name || 'NA').split(' ').filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase(); }
    function avatarHtml(emp, cls = 'w-9 h-9 text-xs') {
      if (emp && emp.photo) return `<img src="${emp.photo}" class="${cls} rounded-full object-cover border border-slate-200 shrink-0" />`;
      return `<div class="${cls} rounded-full bg-navy-900 text-white font-bold flex items-center justify-center shrink-0">${getInitials(emp?.name)}</div>`;
    }

    // ---------- Seed Database ----------
    function seedDatabase() {
      const todayD = nowIST();
      const todayStr = formatDateStr(todayD);
      const yr = todayD.getFullYear(), mo = todayD.getMonth();

      const Departments = ['Engineering', 'HR', 'Sales', 'Marketing', 'Finance', 'Operations', 'Design'];
      const Employees = [
        { id: 'EMP-1001', name: 'Aarav Sharma', phone: '+91 98160-11201', email: 'aarav.sharma@smartattend.in', dept: 'Engineering', role: 'Senior Developer', joinDate: '2022-03-14', salary: 115000, address: '14 Mall Road, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1002', name: 'Priya Verma', phone: '+91 98160-11202', email: 'priya.verma@smartattend.in', dept: 'Engineering', role: 'Frontend Lead', joinDate: '2021-08-01', salary: 125000, address: '28 Ridge View, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1003', name: 'Rohan Mehta', phone: '+91 98160-11203', email: 'rohan.mehta@smartattend.in', dept: 'Engineering', role: 'DevOps Engineer', joinDate: '2023-01-10', salary: 90000, address: 'Sector 4, New Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1004', name: 'Ananya Thakur', phone: '+91 98160-11204', email: 'ananya.thakur@smartattend.in', dept: 'HR', role: 'HR Manager', joinDate: '2020-11-22', salary: 88000, address: 'Chhota Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1005', name: 'Kabir Kapoor', phone: '+91 98160-11205', email: 'kabir.kapoor@smartattend.in', dept: 'Sales', role: 'Sales Executive', joinDate: '2022-07-05', salary: 72000, address: 'Sanjauli, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1006', name: 'Neha Singh', phone: '+91 98160-11206', email: 'neha.singh@smartattend.in', dept: 'Sales', role: 'Account Manager', joinDate: '2021-04-18', salary: 94000, address: 'Khalini, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1007', name: 'Vikram Joshi', phone: '+91 98160-11207', email: 'vikram.joshi@smartattend.in', dept: 'Marketing', role: 'Growth Lead', joinDate: '2022-05-19', salary: 86000, address: 'Kasumpti, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1008', name: 'Simran Kaur', phone: '+91 98160-11208', email: 'simran.kaur@smartattend.in', dept: 'Design', role: 'UI/UX Designer', joinDate: '2024-02-12', salary: 76000, address: 'Boileauganj, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1009', name: 'Aditya Nair', phone: '+91 98160-11209', email: 'aditya.nair@smartattend.in', dept: 'Finance', role: 'Senior Accountant', joinDate: '2021-01-15', salary: 82000, address: 'BCS Colony, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1010', name: 'Meera Iyer', phone: '+91 98160-11210', email: 'meera.iyer@smartattend.in', dept: 'Operations', role: 'Operations Lead', joinDate: '2020-02-20', salary: 96000, address: 'Vikasnagar, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1011', name: 'Karan Chauhan', phone: '+91 98160-11211', email: 'karan.chauhan@smartattend.in', dept: 'Operations', role: 'Logistics Exec', joinDate: '2023-10-08', salary: 54000, address: 'Totu, Shimla, HP', photo: '', status: 'Active' },
        { id: 'EMP-1012', name: 'Riya Gupta', phone: '+91 98160-11212', email: 'riya.gupta@smartattend.in', dept: 'Finance', role: 'FP&A Analyst', joinDate: '2023-04-03', salary: 68000, address: 'Panthaghati, Shimla, HP', photo: '', status: 'Inactive' }
      ];

      const Users = [
        { email: 'superadmin@smartattend.in', password: 'admin123', role: 'Super Admin', name: 'Rajesh Kumar', empId: null },
        { email: 'hr@smartattend.in', password: 'hr123', role: 'HR/Admin', name: 'Ananya Thakur', empId: 'EMP-1004' },
        { email: 'aarav.sharma@smartattend.in', password: 'emp123', role: 'Employee', name: 'Aarav Sharma', empId: 'EMP-1001' }
      ];

      const Holidays = [
        { date: `${yr}-12-25`, name: 'Christmas Day' },
        { date: `${yr}-01-26`, name: 'Republic Day' },
        { date: `${yr}-08-15`, name: 'Independence Day' },
        { date: `${yr}-10-02`, name: 'Gandhi Jayanti' }
      ];

      const LeaveBalances = {};
      Employees.forEach(e => {
        LeaveBalances[e.id] = {
          'Casual Leave': 12, 'Sick Leave': 10, 'Earned Leave': 15, 'Emergency Leave': 5, 'Unpaid Leave': 30, 'Other Leave': 5
        };
      });

      const Attendance = {};
      for (let d = 1; d <= todayD.getDate(); d++) {
        const dt = new Date(yr, mo, d);
        const dk = formatDateStr(dt);
        if (dt.getDay() === 0 || dt.getDay() === 6) continue;
        Attendance[dk] = {};
        Employees.filter(e => e.status === 'Active').forEach((emp, i) => {
          const r = (d * 19 + i * 11) % 100;
          let status = 'Present', checkIn = '09:05', checkOut = '18:00', remarks = '';
          if (r < 8) { status = 'Absent'; checkIn = ''; checkOut = ''; remarks = 'No intimation'; }
          else if (r < 14) { status = 'Leave'; checkIn = ''; checkOut = ''; remarks = 'Approved leave'; }
          else if (r < 24) { status = 'Late'; checkIn = '10:05'; checkOut = '18:30'; remarks = 'Traffic delay'; }
          else if (r < 30) { status = 'Half Day'; checkIn = '09:10'; checkOut = '13:30'; remarks = 'Personal work'; }
          else if (r > 88) { checkOut = '19:45'; remarks = 'Project deadline'; }
          Attendance[dk][emp.id] = { status, checkIn, checkOut, remarks };
        });
      }
      // Leave EMP-1011 unmarked today to showcase Absence Management
      if (Attendance[todayStr]) delete Attendance[todayStr]['EMP-1011'];

      const LeaveRequests = [
        { id: 'LV-1001', empId: 'EMP-1006', type: 'Casual Leave', startDate: todayStr, endDate: todayStr, days: 1, reason: 'Family function', status: 'Approved' },
        { id: 'LV-1002', empId: 'EMP-1003', type: 'Sick Leave', startDate: formatDateStr(new Date(yr, mo, Math.min(todayD.getDate() + 1, 28))), endDate: formatDateStr(new Date(yr, mo, Math.min(todayD.getDate() + 2, 28))), days: 2, reason: 'Viral fever recovery', status: 'Pending' },
        { id: 'LV-1003', empId: 'EMP-1001', type: 'Earned Leave', startDate: formatDateStr(new Date(yr, mo, Math.min(todayD.getDate() + 3, 28))), endDate: formatDateStr(new Date(yr, mo, Math.min(todayD.getDate() + 4, 28))), days: 2, reason: 'Out of station trip', status: 'Pending' }
      ];

      const Settings = {
        shiftStart: '09:00', lateGraceMins: 30, fullDayHours: 8, halfDayHours: 4, weeklyOffs: [0, 6]
      };

      const ActivityLogs = [
        { time: getTimestampIST(), user: 'System', role: 'System', action: 'Seed Initialized', details: 'Pre-seeded database with sample Indian organization data.' }
      ];

      return { Employees, Users, Attendance, LeaveRequests, LeaveBalances, Holidays, Departments, Settings, ActivityLogs };
    }

    function loadDB() {
      try {
        const raw = localStorage.getItem(DB_KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      const s = seedDatabase();
      localStorage.setItem(DB_KEY, JSON.stringify(s));
      return s;
    }
    function saveDB() { localStorage.setItem(DB_KEY, JSON.stringify(db)); }

    let db = loadDB();
    let currentUser = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    let currentView = 'dashboard';
    let empViewMode = 'table';
    let pendingPhoto = '';
    let attMode = 'daily';
    let leaveTab = 'All';
    let calYear = nowIST().getFullYear();
    let calMonth = nowIST().getMonth();
    let charts = { monthly: null, doughnut: null, dept: null };

    function logAction(action, details) {
      db.ActivityLogs.unshift({
        time: getTimestampIST(),
        user: currentUser ? currentUser.name : 'System',
        role: currentUser ? currentUser.role : 'Guest',
        action,
        details
      });
      if (db.ActivityLogs.length > 150) db.ActivityLogs.pop();
      saveDB();
    }

    // ---------- UI Utilities ----------
    function toast(msg, type = 'success') {
      const box = document.getElementById('toastContainer');
      const cls = type === 'error' ? 'bg-rose-600 text-white' : type === 'info' ? 'bg-navy-900 text-white' : 'bg-slate-900 text-white';
      const el = document.createElement('div');
      el.className = `toast-enter pointer-events-auto px-4 py-3 rounded-xl shadow-lg text-xs font-semibold flex items-center gap-2 ${cls}`;
      const icon = document.createElement('i');
      icon.className = `fa-solid ${type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check text-emerald-400'}`;
      const message = document.createElement('span');
      message.textContent = String(msg);
      el.append(icon, message);
      box.appendChild(el);
      setTimeout(() => el.remove(), 3000);
    }
    function openModal(id) { const m = document.getElementById(id); m.classList.remove('hidden'); m.classList.add('flex'); }
    function closeModal(id) { const m = document.getElementById(id); m.classList.add('hidden'); m.classList.remove('flex'); }
    let confirmCb = null;
    function confirmAction(title, msg, cb) {
      document.getElementById('confirmTitle').textContent = title;
      document.getElementById('confirmMsg').textContent = msg;
      confirmCb = cb;
      openModal('confirmModal');
    }
    document.getElementById('confirmOkBtn').onclick = () => { if (confirmCb) confirmCb(); confirmCb = null; closeModal('confirmModal'); };

    function toggleDarkMode() {
      const html = document.documentElement;
      html.classList.toggle('dark');
      const isDark = html.classList.contains('dark');
      document.getElementById('themeIcon').className = isDark ? 'fa-solid fa-sun text-sm' : 'fa-solid fa-moon text-sm';
      localStorage.setItem('smart_attend_theme', isDark ? 'dark' : 'light');
      if (currentView === 'dashboard') renderDashboard();
    }
    function applySavedTheme() {
      if (localStorage.getItem('smart_attend_theme') === 'dark') {
        document.documentElement.classList.add('dark');
        document.getElementById('themeIcon').className = 'fa-solid fa-sun text-sm';
      }
    }

    function updateClocks() {
      const str = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }) + ' IST';
      const c1 = document.getElementById('loginIstClock');
      const c2 = document.getElementById('headerIstClock');
      if (c1) c1.textContent = str;
      if (c2) c2.textContent = str;
    }

    // ---------- Auth & RBAC ----------
    // Client-side rate limiting is a deterrent only. Production lockouts must be
    // enforced by a server so users cannot bypass them by editing browser storage.
    const LOGIN_LOCK_KEY = 'smart_attend_login_lockouts_v1';
    const LOGIN_MAX_ATTEMPTS = 4;
    const LOGIN_FIRST_LOCK_MS = 10 * 60 * 1000;
    const LOGIN_ESCALATED_LOCK_MS = 30 * 60 * 1000;
    let loginCountdownTimer = null;

    function readLoginLocks() {
      try { return JSON.parse(localStorage.getItem(LOGIN_LOCK_KEY) || '{}'); }
      catch (_) { return {}; }
    }
    function writeLoginLocks(locks) {
      try { localStorage.setItem(LOGIN_LOCK_KEY, JSON.stringify(locks)); } catch (_) {}
    }
    function loginLockKey(identifier) {
      // Do not store the raw email/employee ID as the object key.
      return btoa(unescape(encodeURIComponent(identifier))).replace(/[^a-zA-Z0-9]/g, '').slice(0, 100);
    }
    function formatLockTime(ms) {
      const total = Math.max(0, Math.ceil(ms / 1000));
      const minutes = Math.floor(total / 60);
      const seconds = total % 60;
      return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
    }
    function showLoginLockMessage(lock, key) {
      const err = document.getElementById('loginError');
      const form = document.getElementById('loginForm');
      const submit = form.querySelector('button[type="submit"]');
      const email = document.getElementById('loginEmail');
      const password = document.getElementById('loginPassword');
      if (loginCountdownTimer) clearInterval(loginCountdownTimer);
      email.disabled = true;
      password.disabled = true;
      submit.disabled = true;
      submit.classList.add('opacity-50', 'cursor-not-allowed');
      const update = () => {
        const remaining = lock.until - Date.now();
        if (remaining <= 0) {
          clearInterval(loginCountdownTimer);
          loginCountdownTimer = null;
          email.disabled = false;
          password.disabled = false;
          submit.disabled = false;
          submit.classList.remove('opacity-50', 'cursor-not-allowed');
          err.classList.add('hidden');
          return;
        }
        const warning = lock.durationMs === LOGIN_ESCALATED_LOCK_MS
          ? 'Repeated failed sign-in attempts. Please reset your password before trying again.'
          : 'Too many incorrect attempts. Please wait before trying again.';
        err.textContent = `${warning} Login available in ${formatLockTime(remaining)}.`;
        err.classList.remove('hidden');
      };
      update();
      loginCountdownTimer = setInterval(update, 1000);
    }
    function getActiveLoginLock(identifier) {
      const locks = readLoginLocks();
      const key = loginLockKey(identifier);
      const lock = locks[key];
      if (lock && lock.until > Date.now()) return { key, lock };
      return { key, lock: null };
    }
    function recordFailedLogin(identifier) {
      const locks = readLoginLocks();
      const key = loginLockKey(identifier);
      const record = locks[key] || { attempts: 0, escalated: false, until: 0 };
      record.attempts += 1;
      if (record.attempts >= LOGIN_MAX_ATTEMPTS) {
        record.escalated = Boolean(record.escalated);
        const duration = record.escalated ? LOGIN_ESCALATED_LOCK_MS : LOGIN_FIRST_LOCK_MS;
        record.until = Date.now() + duration;
        record.durationMs = duration;
        record.attempts = 0;
        // After the first 10-minute lockout, the next group of four failures
        // triggers 30 minutes and explicitly advises password reset.
        if (!record.escalated) record.escalated = true;
        record.messageEscalated = duration === LOGIN_ESCALATED_LOCK_MS;
      }
      locks[key] = record;
      writeLoginLocks(locks);
      return { key, lock: record.until > Date.now() ? record : null, attempts: record.attempts };
    }

    document.getElementById('loginForm').addEventListener('submit', e => {
      e.preventDefault();
      const id = document.getElementById('loginEmail').value.trim().toLowerCase();
      const pwd = document.getElementById('loginPassword').value;
      const err = document.getElementById('loginError');
      const activeLock = getActiveLoginLock(id);
      if (activeLock.lock) {
        showLoginLockMessage(activeLock.lock, activeLock.key);
        return;
      }
      const user = db.Users.find(u => (u.email.toLowerCase() === id || (u.empId && u.empId.toLowerCase() === id)) && u.password === pwd);
      if (!user) {
        const failed = recordFailedLogin(id);
        if (failed.lock) {
          showLoginLockMessage(failed.lock, failed.key);
        } else {
          const remaining = LOGIN_MAX_ATTEMPTS - failed.attempts;
          err.textContent = `Incorrect email/ID or password. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before a 10-minute lockout.`;
          err.classList.remove('hidden');
        }
        document.getElementById('loginPassword').value = '';
        return;
      }
      // Successful authentication clears the failure history for this account.
      const locks = readLoginLocks();
      delete locks[loginLockKey(id)];
      writeLoginLocks(locks);
      if (loginCountdownTimer) clearInterval(loginCountdownTimer);
      document.getElementById('loginEmail').disabled = false;
      document.getElementById('loginPassword').disabled = false;
      const submit = document.querySelector('#loginForm button[type="submit"]');
      submit.disabled = false;
      submit.classList.remove('opacity-50', 'cursor-not-allowed');
      err.classList.add('hidden');
      currentUser = user;
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
      logAction('Login', `${user.name} signed in as ${user.role}`);
      initAppForUser();
    });

    function logout() {
      logAction('Logout', `${currentUser?.name || 'User'} signed out`);
      currentUser = null;
      sessionStorage.removeItem(SESSION_KEY);
      document.getElementById('appShell').classList.add('hidden');
      document.getElementById('authScreen').classList.remove('hidden');
    }

    function sendPasswordReset() {
      const email = document.getElementById('resetPwdEmail').value.trim();
      if (!email) return toast('Enter an email address', 'error');
      closeModal('resetPwdModal');
      toast('Password reset email is not configured. Please contact your HR/Admin to reset your password.', 'info');
    }

    function toggleSidebarCollapse() {
      const sb = document.getElementById('sidebar');
      const icon = document.getElementById('collapseIcon');
      sb.classList.toggle('sidebar-collapsed');
      if (sb.classList.contains('sidebar-collapsed')) {
        sb.classList.replace('w-64', 'w-20'); icon.classList.replace('fa-angles-left', 'fa-angles-right');
      } else {
        sb.classList.replace('w-20', 'w-64'); icon.classList.replace('fa-angles-right', 'fa-angles-left');
      }
    }
    function toggleMobileSidebar(open) {
      document.getElementById('sidebar').classList.toggle('-translate-x-full', !open);
      document.getElementById('mobileOverlay').classList.toggle('hidden', !open);
    }

    const NAV_ITEMS = [
      { id: 'dashboard', label: 'Dashboard', icon: 'fa-chart-pie', roles: ['Super Admin', 'HR/Admin'] },
      { id: 'employees', label: 'Employees', icon: 'fa-users', roles: ['Super Admin', 'HR/Admin'] },
      { id: 'attendance', label: 'Attendance', icon: 'fa-calendar-check', roles: ['Super Admin', 'HR/Admin'] },
      { id: 'leaves', label: 'Leaves', icon: 'fa-plane-departure', roles: ['Super Admin', 'HR/Admin'] },
      { id: 'absences', label: 'Absences', icon: 'fa-user-xmark', roles: ['Super Admin', 'HR/Admin'] },
      { id: 'calendar', label: 'Calendar', icon: 'fa-calendar-days', roles: ['Super Admin', 'HR/Admin'] },
      { id: 'reports', label: 'Reports & Excel', icon: 'fa-file-excel', roles: ['Super Admin', 'HR/Admin'] },
      { id: 'logs', label: 'Activity Logs', icon: 'fa-clock-rotate-left', roles: ['Super Admin'] },
      { id: 'settings', label: 'Settings & Backup', icon: 'fa-gear', roles: ['Super Admin'] },
      { id: 'portal', label: 'My Portal', icon: 'fa-id-badge', roles: ['Employee'] }
    ];

    function initAppForUser() {
      // Never trust a role supplied by sessionStorage; resolve the account against
      // the locally stored user record before showing any protected screen.
      if (!currentUser || !db.Users.some(u =>
        u.email === currentUser.email && u.password === currentUser.password &&
        u.role === currentUser.role && u.empId === currentUser.empId
      )) {
        currentUser = null;
        sessionStorage.removeItem(SESSION_KEY);
        document.getElementById('appShell').classList.add('hidden');
        document.getElementById('authScreen').classList.remove('hidden');
        return;
      }
      document.getElementById('authScreen').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');
      document.getElementById('sidebarRoleLabel').textContent = currentUser.role;
      document.getElementById('sidebarUserName').textContent = currentUser.name;
      document.getElementById('sidebarUserEmail').textContent = currentUser.email;
      document.getElementById('sidebarUserAvatar').textContent = getInitials(currentUser.name);

      const allowed = NAV_ITEMS.filter(n => n.roles.includes(currentUser.role));
      document.getElementById('sidebarNav').innerHTML = allowed.map(n => `
        <button onclick="switchView('${n.id}')" data-view="${n.id}" class="nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white transition">
          <i class="fa-solid ${n.icon} w-5 text-center"></i>
          <span class="nav-label truncate">${n.label}</span>
        </button>
      `).join('');

      syncAllDropdowns();
      const today = getTodayIST();
      document.getElementById('attDateInput').value = today;
      document.getElementById('absDateInput').value = today;
      document.getElementById('repFromDate').value = today.slice(0, 7) + '-01';
      document.getElementById('repToDate').value = today;

      switchView(currentUser.role === 'Employee' ? 'portal' : 'dashboard');
    }

    function switchView(id) {
      // Enforce the role allow-list even if switchView is called manually.
      const permission = NAV_ITEMS.find(n => n.id === id);
      if (!currentUser || !permission || !permission.roles.includes(currentUser.role)) {
        toast('You are not authorized to open this section.', 'error');
        return;
      }
      currentView = id;
      document.querySelectorAll('.view-section').forEach(s => s.classList.add('hidden'));
      document.getElementById(`view-${id}`).classList.remove('hidden');
      document.querySelectorAll('#sidebarNav .nav-item').forEach(btn => {
        if (btn.dataset.view === id) btn.className = 'nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white shadow-md transition';
        else btn.className = 'nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-300 hover:bg-white/10 hover:text-white transition';
      });
      const meta = NAV_ITEMS.find(n => n.id === id);
      document.getElementById('pageTitle').textContent = meta ? meta.label : 'Dashboard';
      toggleMobileSidebar(false);

      if (id === 'dashboard') renderDashboard();
      if (id === 'employees') renderEmployees();
      if (id === 'attendance') renderAttendance();
      if (id === 'leaves') renderLeaves();
      if (id === 'absences') renderAbsences();
      if (id === 'calendar') renderCalendar();
      if (id === 'reports') renderReportsHub();
      if (id === 'logs') renderLogs();
      if (id === 'settings') renderSettings();
      if (id === 'portal') renderPortal();
    }

    function syncAllDropdowns() {
      const deptOpts = `<option value="All">All Departments</option>` + db.Departments.map(d => `<option value="${d}">${d}</option>`).join('');
      ['empDeptFilter', 'attDeptFilter', 'repDeptFilter'].forEach(id => {
        const el = document.getElementById(id); if (el) el.innerHTML = deptOpts;
      });
      const empDeptF = document.getElementById('empDeptField');
      if (empDeptF) empDeptF.innerHTML = db.Departments.map(d => `<option value="${d}">${d}</option>`).join('');

      const roles = [...new Set(db.Employees.map(e => e.role).filter(Boolean))].sort();
      const df = document.getElementById('empDesigFilter');
      if (df) df.innerHTML = `<option value="All">All Designations</option>` + roles.map(r => `<option value="${r}">${r}</option>`).join('');

      const empOpts = `<option value="All">All Employees</option>` + db.Employees.map(e => `<option value="${e.id}">${e.id} - ${e.name}</option>`).join('');
      ['calEmpFilter', 'repEmpFilter'].forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = empOpts; });
      const lvEmp = document.getElementById('lvEmpField');
      if (lvEmp) lvEmp.innerHTML = db.Employees.filter(e => e.status === 'Active').map(e => `<option value="${e.id}">${e.name} (${e.id})</option>`).join('');
    }

    // ---------- 2. ADMIN DASHBOARD ----------
    function renderDashboard() {
      const today = getTodayIST();
      const active = db.Employees.filter(e => e.status === 'Active');
      const total = active.length;
      const dayRec = db.Attendance[today] || {};
      let present = 0, absent = 0, leave = 0, late = 0, halfDay = 0;
      active.forEach(e => {
        const st = dayRec[e.id]?.status;
        if (st === 'Present') present++;
        else if (st === 'Absent') absent++;
        else if (st === 'Leave') leave++;
        else if (st === 'Late') late++;
        else if (st === 'Half Day') halfDay++;
      });
      const pct = total ? Math.round(((present + late + halfDay * 0.5) / total) * 100) : 0;

      document.getElementById('kpi-total').textContent = total;
      document.getElementById('kpi-present').textContent = present;
      document.getElementById('kpi-absent').textContent = absent;
      document.getElementById('kpi-leave').textContent = leave;
      document.getElementById('kpi-late').textContent = late;
      document.getElementById('kpi-halfday').textContent = halfDay;
      document.getElementById('kpi-rate').textContent = pct + '%';
      document.getElementById('kpi-rate-bar').style.width = pct + '%';
      document.getElementById('dashMonthLabel').textContent = nowIST().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

      const textColor = document.documentElement.classList.contains('dark') ? '#cbd5e1' : '#475569';
      const curMo = today.slice(0, 7);
      const dates = Object.keys(db.Attendance).filter(d => d.startsWith(curMo)).sort();

      if (charts.monthly) charts.monthly.destroy();
      charts.monthly = new Chart(document.getElementById('chartMonthly'), {
        type: 'bar',
        data: {
          labels: dates.map(d => d.slice(8)),
          datasets: [
            { label: 'Present', data: dates.map(d => Object.values(db.Attendance[d]).filter(r => r.status === 'Present' || r.status === 'Half Day').length), backgroundColor: '#10b981', borderRadius: 4 },
            { label: 'Late', data: dates.map(d => Object.values(db.Attendance[d]).filter(r => r.status === 'Late').length), backgroundColor: '#f97316', borderRadius: 4 },
            { label: 'Leave', data: dates.map(d => Object.values(db.Attendance[d]).filter(r => r.status === 'Leave').length), backgroundColor: '#f59e0b', borderRadius: 4 },
            { label: 'Absent', data: dates.map(d => Object.values(db.Attendance[d]).filter(r => r.status === 'Absent').length), backgroundColor: '#f43f5e', borderRadius: 4 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { position: 'top', labels: { color: textColor, font: { size: 11 } } } },
          scales: { x: { stacked: true, ticks: { color: textColor } }, y: { stacked: true, beginAtZero: true, ticks: { color: textColor } } }
        }
      });

      if (charts.doughnut) charts.doughnut.destroy();
      charts.doughnut = new Chart(document.getElementById('chartDoughnut'), {
        type: 'doughnut',
        data: {
          labels: ['Present', 'Late', 'Half Day', 'Leave', 'Absent'],
          datasets: [{ data: [present, late, halfDay, leave, absent], backgroundColor: ['#10b981', '#f97316', '#0ea5e9', '#f59e0b', '#f43f5e'], borderWidth: 2 }]
        },
        options: { responsive: true, maintainAspectRatio: false, cutout: '65%', plugins: { legend: { position: 'bottom', labels: { color: textColor, font: { size: 11 } } } } }
      });

      const deptRates = db.Departments.map(dept => {
        const emps = active.filter(e => e.dept === dept);
        if (!emps.length || !dates.length) return 0;
        let poss = 0, score = 0;
        dates.forEach(d => emps.forEach(e => {
          const st = db.Attendance[d]?.[e.id]?.status;
          if (!st) return;
          poss++;
          if (st === 'Present' || st === 'Late') score += 1;
          else if (st === 'Half Day') score += 0.5;
        }));
        return poss ? Math.round((score / poss) * 100) : 0;
      });

      if (charts.dept) charts.dept.destroy();
      charts.dept = new Chart(document.getElementById('chartDept'), {
        type: 'bar',
        data: { labels: db.Departments, datasets: [{ data: deptRates, backgroundColor: '#1e3a5f', borderRadius: 6 }] },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { x: { min: 0, max: 100, ticks: { color: textColor, callback: v => v + '%' } }, y: { ticks: { color: textColor } } }
        }
      });

      document.getElementById('dashActivityFeed').innerHTML = db.ActivityLogs.slice(0, 8).map(l => `
        <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 flex items-start gap-2.5 text-xs">
          <span class="w-2 h-2 rounded-full bg-blue-500 mt-1.5 shrink-0"></span>
          <div class="min-w-0 flex-1">
            <p class="font-semibold truncate">${l.action} <span class="font-normal text-slate-500">by ${l.user}</span></p>
            <p class="text-[11px] text-slate-500 truncate">${l.details}</p>
            <p class="text-[10px] text-slate-400 mt-0.5">${l.time}</p>
          </div>
        </div>
      `).join('');
    }

    // ---------- 3. EMPLOYEE MANAGEMENT ----------
    function nextEmpId() {
      let max = 1000;
      db.Employees.forEach(e => { const m = (e.id || '').match(/(\d+)/); if (m) max = Math.max(max, +m[1]); });
      return `EMP-${max + 1}`;
    }
    function setEmpView(mode) {
      empViewMode = mode;
      document.getElementById('empTableWrap').classList.toggle('hidden', mode !== 'table');
      document.getElementById('empGridWrap').classList.toggle('hidden', mode !== 'grid');
      document.getElementById('empBtnTable').className = mode === 'table' ? 'px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-700 text-navy-900 dark:text-white shadow-sm' : 'px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-500';
      document.getElementById('empBtnGrid').className = mode === 'grid' ? 'px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-700 text-navy-900 dark:text-white shadow-sm' : 'px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-500';
      renderEmployees();
    }
    function renderEmployees() {
      const active = db.Employees.filter(e => e.status === 'Active').length;
      document.getElementById('empStatTotal').textContent = db.Employees.length;
      document.getElementById('empStatActive').textContent = active;
      document.getElementById('empStatInactive').textContent = db.Employees.length - active;
      document.getElementById('empStatDepts').textContent = db.Departments.length;

      const q = document.getElementById('empSearch').value.toLowerCase();
      const df = document.getElementById('empDeptFilter').value;
      const rlf = document.getElementById('empDesigFilter').value;
      const stf = document.getElementById('empStatusFilter').value;

      const list = db.Employees.filter(e => {
        if (q && !e.name.toLowerCase().includes(q) && !e.id.toLowerCase().includes(q)) return false;
        if (df !== 'All' && e.dept !== df) return false;
        if (rlf !== 'All' && e.role !== rlf) return false;
        if (stf !== 'All' && e.status !== stf) return false;
        return true;
      });

      document.getElementById('empTableBody').innerHTML = list.map(e => `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
          <td class="py-3 px-4 font-mono text-xs font-bold text-navy-800 dark:text-blue-400">${e.id}</td>
          <td class="py-3 px-4"><div class="flex items-center gap-3">${avatarHtml(e)}<div><p class="font-semibold text-xs">${e.name}</p><p class="text-[11px] text-slate-500">${e.email}</p></div></div></td>
          <td class="py-3 px-4"><p class="text-xs font-semibold">${e.dept}</p><p class="text-[11px] text-slate-500">${e.role}</p></td>
          <td class="py-3 px-4 text-xs">${e.phone}</td>
          <td class="py-3 px-4 text-xs text-slate-500">${e.joinDate}</td>
          <td class="py-3 px-4"><button onclick="toggleEmpStatus('${e.id}')" class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${e.status === 'Active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">${e.status}</button></td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            <button onclick="viewEmpProfile('${e.id}')" class="p-1.5 text-slate-500 hover:text-navy-900 dark:hover:text-white" title="Profile"><i class="fa-regular fa-eye"></i></button>
            <button onclick="openEmployeeModal('${e.id}')" class="p-1.5 text-slate-500 hover:text-blue-600" title="Edit"><i class="fa-regular fa-pen-to-square"></i></button>
            <button onclick="deleteEmployee('${e.id}')" class="p-1.5 text-slate-500 hover:text-rose-600" title="Delete"><i class="fa-regular fa-trash-can"></i></button>
          </td>
        </tr>
      `).join('') || `<tr><td colspan="7" class="py-8 text-center text-slate-400">No employees found.</td></tr>`;

      document.getElementById('empGridWrap').innerHTML = list.map(e => `
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-3">${avatarHtml(e, 'w-11 h-11 text-sm')}<div><p class="font-bold text-sm">${e.name}</p><p class="text-[11px] font-mono text-navy-700 dark:text-blue-400">${e.id}</p></div></div>
            <button onclick="toggleEmpStatus('${e.id}')" class="px-2 py-0.5 rounded-full text-[10px] font-bold ${e.status === 'Active' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}">${e.status}</button>
          </div>
          <div class="mt-3 text-xs space-y-1 text-slate-500">
            <p class="font-semibold text-slate-700 dark:text-slate-200">${e.role} · ${e.dept}</p>
            <p><i class="fa-solid fa-phone mr-1.5 w-3"></i>${e.phone}</p>
            <p class="truncate"><i class="fa-solid fa-envelope mr-1.5 w-3"></i>${e.email}</p>
          </div>
          <div class="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <button onclick="viewEmpProfile('${e.id}')" class="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold">Profile</button>
            <button onclick="openEmployeeModal('${e.id}')" class="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">Edit</button>
            <button onclick="deleteEmployee('${e.id}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">Delete</button>
          </div>
        </div>
      `).join('');
    }
    function handleEmpPhoto(e) {
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        pendingPhoto = ev.target.result;
        document.getElementById('empPhotoPreview').innerHTML = `<img src="${pendingPhoto}" class="w-full h-full object-cover" />`;
      };
      reader.readAsDataURL(file);
    }
    function clearEmpPhoto() {
      pendingPhoto = '';
      document.getElementById('empPhotoPreview').innerHTML = `<i class="fa-solid fa-user"></i>`;
    }
    function canManageEmployees() {
      return Boolean(currentUser && ['Super Admin', 'HR/Admin'].includes(currentUser.role));
    }
    function requireRole(roles, action = 'perform this action') {
      if (!currentUser || !roles.includes(currentUser.role)) {
        toast(`Permission denied: you cannot ${action}.`, 'error');
        return false;
      }
      return true;
    }
    function generateEmployeePassword() {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
      const bytes = new Uint8Array(16);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
      else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      let password = '';
      for (const byte of bytes) password += alphabet[byte % alphabet.length];
      document.getElementById('empLoginPassword').value = password;
    }
    function openEmployeeModal(editId = '') {
      if (!canManageEmployees()) return toast('Only HR/Admin and Super Admin can add or edit employees.', 'error');
      const form = document.getElementById('employeeForm'); form.reset();
      pendingPhoto = '';
      const credentialPanel = document.getElementById('empLoginCredentials');
      const credentialInput = document.getElementById('empLoginPassword');
      credentialPanel.classList.toggle('hidden', Boolean(editId));
      credentialInput.required = !editId;
      if (editId) {
        const e = db.Employees.find(x => x.id === editId); if (!e) return;
        document.getElementById('empModalTitle').textContent = 'Edit Employee';
        document.getElementById('empEditId').value = e.id;
        document.getElementById('empIdField').value = e.id;
        document.getElementById('empNameField').value = e.name;
        document.getElementById('empPhoneField').value = e.phone;
        document.getElementById('empEmailField').value = e.email;
        document.getElementById('empDeptField').value = e.dept;
        document.getElementById('empRoleField').value = e.role;
        document.getElementById('empJoinField').value = e.joinDate;
        document.getElementById('empSalaryField').value = e.salary || '';
        document.getElementById('empAddressField').value = e.address || '';
        document.getElementById('empStatusField').value = e.status;
        pendingPhoto = e.photo || '';
        document.getElementById('empPhotoPreview').innerHTML = pendingPhoto ? `<img src="${pendingPhoto}" class="w-full h-full object-cover" />` : getInitials(e.name);
      } else {
        document.getElementById('empModalTitle').textContent = 'Add New Employee';
        document.getElementById('empEditId').value = '';
        document.getElementById('empIdField').value = nextEmpId();
        document.getElementById('empJoinField').value = getTodayIST();
        document.getElementById('empPhotoPreview').innerHTML = `<i class="fa-solid fa-user"></i>`;
        generateEmployeePassword();
      }
      openModal('employeeModal');
    }
    document.getElementById('employeeForm').addEventListener('submit', e => {
      e.preventDefault();
      if (!canManageEmployees()) return toast('Permission denied: employee management is restricted to HR/Admin and Super Admin.', 'error');
      const editId = document.getElementById('empEditId').value;
      const loginPassword = document.getElementById('empLoginPassword').value;
      const rec = {
        id: document.getElementById('empIdField').value,
        name: document.getElementById('empNameField').value.trim(),
        phone: document.getElementById('empPhoneField').value.trim(),
        email: document.getElementById('empEmailField').value.trim(),
        dept: document.getElementById('empDeptField').value,
        role: document.getElementById('empRoleField').value.trim(),
        joinDate: document.getElementById('empJoinField').value,
        salary: document.getElementById('empSalaryField').value ? Number(document.getElementById('empSalaryField').value) : null,
        address: document.getElementById('empAddressField').value.trim(),
        status: document.getElementById('empStatusField').value,
        photo: pendingPhoto
      };
      const duplicateEmail = db.Users.some(u => u.email.toLowerCase() === rec.email.toLowerCase() && u.empId !== rec.id);
      if (duplicateEmail) return toast('This email address is already assigned to another login account.', 'error');
      let issuedCredentials = null;
      if (editId) {
        const idx = db.Employees.findIndex(x => x.id === editId);
        if (idx > -1) db.Employees[idx] = rec;
        const linkedUser = db.Users.find(u => u.empId === rec.id);
        if (linkedUser) { linkedUser.email = rec.email; linkedUser.name = rec.name; }
        logAction('Employee Updated', `${rec.name} (${rec.id})`);
        toast('Employee updated successfully');
      } else {
        if (loginPassword.length < 10) return toast('Temporary password must be at least 10 characters.', 'error');
        if (db.Users.some(u => u.empId === rec.id)) return toast('A login account already exists for this Employee ID.', 'error');
        db.Employees.push(rec);
        db.LeaveBalances[rec.id] = { 'Casual Leave': 12, 'Sick Leave': 10, 'Earned Leave': 15, 'Emergency Leave': 5, 'Unpaid Leave': 30, 'Other Leave': 5 };
        db.Users.push({ email: rec.email, password: loginPassword, role: 'Employee', name: rec.name, empId: rec.id });
        issuedCredentials = { id: rec.id, email: rec.email, password: loginPassword };
        logAction('Employee Added', `${rec.name} (${rec.id}); employee login created by ${currentUser.name}`);
        toast('Employee and sign-in account created successfully');
      }
      saveDB(); syncAllDropdowns(); renderEmployees(); closeModal('employeeModal');
      if (issuedCredentials) {
        window.alert(`New employee account created.

Employee ID: ${issuedCredentials.id}
Email: ${issuedCredentials.email}
Temporary password: ${issuedCredentials.password}

Share these credentials with the employee privately. Ask them to change the password after their first sign-in.`);
      }
    });
    function toggleEmpStatus(id) {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'change employee status')) return;
      const e = db.Employees.find(x => x.id === id); if (!e) return;
      e.status = e.status === 'Active' ? 'Inactive' : 'Active';
      saveDB(); logAction('Status Changed', `${e.name} set to ${e.status}`);
      renderEmployees(); toast(`${e.name} is now ${e.status}`, 'info');
    }
    function deleteEmployee(id) {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'delete employees')) return;
      const e = db.Employees.find(x => x.id === id); if (!e) return;
      confirmAction('Delete Employee?', `Remove ${e.name} (${e.id}) permanently?`, () => {
        db.Employees = db.Employees.filter(x => x.id !== id);
        db.Users = db.Users.filter(u => u.empId !== id);
        delete db.LeaveBalances[id];
        Object.keys(db.Attendance).forEach(day => { if (db.Attendance[day]) delete db.Attendance[day][id]; });
        db.LeaveRequests = db.LeaveRequests.filter(l => l.empId !== id);
        if (currentUser && currentUser.empId === id) logout();
        saveDB(); logAction('Employee Deleted', `${e.name} (${e.id}); linked login and records removed`);
        syncAllDropdowns(); renderEmployees(); toast('Employee deleted');
      });
    }
    function viewEmpProfile(id) {
      const e = db.Employees.find(x => x.id === id); if (!e) return;
      const curMo = getTodayIST().slice(0, 7);
      let p = 0, a = 0, l = 0, lv = 0;
      Object.keys(db.Attendance).filter(d => d.startsWith(curMo)).forEach(d => {
        const st = db.Attendance[d]?.[id]?.status;
        if (st === 'Present') p++; else if (st === 'Absent') a++; else if (st === 'Late') l++; else if (st === 'Leave') lv++;
      });
      const bal = db.LeaveBalances[id] || {};
      document.getElementById('profileModalBody').innerHTML = `
        <div class="flex items-center gap-4">
          ${avatarHtml(e, 'w-16 h-16 text-xl')}
          <div><h4 class="text-lg font-extrabold">${e.name}</h4><p class="text-xs text-slate-500">${e.role} · ${e.dept} · <span class="font-mono font-bold">${e.id}</span></p></div>
        </div>
        <div class="grid grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl">
          <div><span class="text-slate-400">Mobile:</span> <p class="font-semibold">${e.phone}</p></div>
          <div><span class="text-slate-400">Email:</span> <p class="font-semibold truncate">${e.email}</p></div>
          <div><span class="text-slate-400">Joined:</span> <p class="font-semibold">${e.joinDate}</p></div>
          <div><span class="text-slate-400">Salary:</span> <p class="font-semibold">${e.salary ? '₹' + e.salary.toLocaleString('en-IN') : 'Not set'}</p></div>
          <div class="col-span-2"><span class="text-slate-400">Address:</span> <p class="font-semibold">${e.address || '—'}</p></div>
        </div>
        <div class="grid grid-cols-4 gap-2 text-center">
          <div class="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50"><p class="text-lg font-extrabold text-emerald-600">${p}</p><p class="text-[10px] font-bold">Present</p></div>
          <div class="p-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/50"><p class="text-lg font-extrabold text-orange-600">${l}</p><p class="text-[10px] font-bold">Late</p></div>
          <div class="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50"><p class="text-lg font-extrabold text-amber-600">${lv}</p><p class="text-[10px] font-bold">Leave</p></div>
          <div class="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50"><p class="text-lg font-extrabold text-rose-600">${a}</p><p class="text-[10px] font-bold">Absent</p></div>
        </div>
        <div><p class="text-xs font-bold mb-2">Leave Balances</p><div class="grid grid-cols-3 gap-2 text-[11px]">${Object.entries(bal).map(([k, v]) => `<div class="p-2 rounded-lg border border-slate-200 dark:border-slate-700"><p class="text-slate-500 truncate">${k}</p><p class="font-bold text-sm">${v}d</p></div>`).join('')}</div></div>
      `;
      openModal('profileModal');
    }
    function downloadEmpTemplate() {
      const ws = XLSX.utils.json_to_sheet([{ Name: 'Sample Employee', Phone: '+91 98160-00000', Email: 'sample@company.in', Department: 'Engineering', Designation: 'Developer', JoinDate: getTodayIST(), Salary: 60000, Address: 'Shimla, HP', Status: 'Active' }]);
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Template');
      XLSX.writeFile(wb, 'Employee_Import_Template.xlsx');
    }
    function importEmployeesExcel(e) {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'import employees')) { e.target.value = ''; return; }
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
        const wb = XLSX.read(ev.target.result, { type: 'array' });
        if (!wb.SheetNames.length) throw new Error('No worksheet');
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
        let added = 0;
        const issued = [];
        rows.forEach(r => {
          const name = String(r.Name || '').trim();
          const email = String(r.Email || '').trim().toLowerCase();
          if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
          if (db.Users.some(u => u.email.toLowerCase() === email)) return;
          const id = nextEmpId();
          const employee = { id, name, phone: String(r.Phone || ''), email, dept: String(r.Department || db.Departments[0]), role: String(r.Designation || 'Staff'), joinDate: r.JoinDate || getTodayIST(), salary: r.Salary ? Number(r.Salary) : null, address: String(r.Address || ''), photo: '', status: ['Active', 'Inactive'].includes(String(r.Status || 'Active')) ? String(r.Status || 'Active') : 'Active' };
          const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
          const bytes = new Uint8Array(18); crypto.getRandomValues(bytes);
          const tempPassword = Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
          db.Employees.push(employee);
          db.Users.push({ email, password: tempPassword, role: 'Employee', name, empId: id });
          db.LeaveBalances[id] = { 'Casual Leave': 12, 'Sick Leave': 10, 'Earned Leave': 15, 'Emergency Leave': 5, 'Unpaid Leave': 30, 'Other Leave': 5 };
          issued.push(`Employee ID: ${id} | Email: ${email} | Temporary password: ${tempPassword}`);
          added++;
        });
        saveDB(); syncAllDropdowns(); renderEmployees();
        logAction('Bulk Import', `Imported ${added} employees with login accounts from Excel`);
        toast(`Imported ${added} employees and created their login accounts`);
        if (issued.length) window.alert('New employee login credentials (share privately):\n\n' + issued.join('\n\n') + '\n\nAsk employees to change their password after sign-in.');
        } catch (err) { toast('Could not read employee workbook. Check the Excel file.', 'error'); }
        finally { e.target.value = ''; }
      };
      reader.readAsArrayBuffer(file);
    }

    // ---------- 4. ATTENDANCE MANAGEMENT ----------
    function setAttMode(mode) {
      attMode = mode;
      ['daily', 'weekly', 'monthly'].forEach(m => {
        document.getElementById('attMode' + m[0].toUpperCase() + m.slice(1)).className =
          m === mode ? 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-700 shadow-sm text-navy-900 dark:text-white' : 'px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500';
      });
      renderAttendance();
    }
    function renderAttendance() {
      const dateKey = document.getElementById('attDateInput').value || getTodayIST();
      const df = document.getElementById('attDeptFilter').value;
      const sf = document.getElementById('attStatusFilter').value;
      const q = document.getElementById('attSearch').value.toLowerCase();
      const emps = db.Employees.filter(e => e.status === 'Active' && (df === 'All' || e.dept === df) && (!q || e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q)));
      const cont = document.getElementById('attTableContainer');

      if (attMode === 'daily') {
        const dayObj = db.Attendance[dateKey] || {};
        const filtered = emps.filter(e => sf === 'All' || (dayObj[e.id]?.status || 'Unmarked') === sf);
        cont.innerHTML = `<table class="w-full text-left text-sm">
          <thead><tr class="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500 border-b border-slate-200 dark:border-slate-700">
            <th class="py-3 px-3 w-8"><input type="checkbox" onclick="document.querySelectorAll('.att-chk').forEach(c=>c.checked=this.checked)" /></th>
            <th class="py-3 px-3">ID &amp; Name</th><th class="py-3 px-3">Dept</th><th class="py-3 px-3">Date</th>
            <th class="py-3 px-3">Check In</th><th class="py-3 px-3">Check Out</th><th class="py-3 px-3">Hours / OT</th>
            <th class="py-3 px-3">Status</th><th class="py-3 px-3">Remarks</th>
          </tr></thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            ${filtered.map(e => {
              const r = dayObj[e.id] || { status: '', checkIn: '', checkOut: '', remarks: '' };
              const hrs = calcHours(r.checkIn, r.checkOut);
              return `<tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td class="py-2.5 px-3"><input type="checkbox" class="att-chk" value="${e.id}" /></td>
                <td class="py-2.5 px-3"><p class="text-xs font-bold">${e.name}</p><p class="text-[10px] font-mono text-slate-400">${e.id}</p></td>
                <td class="py-2.5 px-3 text-xs">${e.dept}</td>
                <td class="py-2.5 px-3 text-xs font-mono text-slate-500">${dateKey}</td>
                <td class="py-2.5 px-3"><input type="time" value="${r.checkIn || ''}" onchange="setAttField('${dateKey}','${e.id}','checkIn',this.value)" class="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" /></td>
                <td class="py-2.5 px-3"><input type="time" value="${r.checkOut || ''}" onchange="setAttField('${dateKey}','${e.id}','checkOut',this.value)" class="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" /></td>
                <td class="py-2.5 px-3 text-xs font-semibold">${hrs.total}h ${hrs.overtime > 0 ? `<span class="text-emerald-600">(+${hrs.overtime}h OT)</span>` : ''}</td>
                <td class="py-2.5 px-3">
                  <select onchange="setAttField('${dateKey}','${e.id}','status',this.value)" class="px-2 py-1 rounded-lg border text-xs font-semibold ${STATUS_STYLE[r.status] || 'border-slate-300 bg-white dark:bg-slate-800'}">
                    <option value="">-- Unmarked --</option>
                    ${ALL_STATUSES.map(s => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                  </select>
                </td>
                <td class="py-2.5 px-3"><input type="text" value="${r.remarks || ''}" placeholder="Remark..." onchange="setAttField('${dateKey}','${e.id}','remarks',this.value)" class="w-32 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" /></td>
              </tr>`;
            }).join('')}
          </tbody></table>`;
      } else {
        const mo = dateKey.slice(0, 7);
        const days = attMode === 'weekly' ? getWeekDates(dateKey) : Object.keys(db.Attendance).filter(d => d.startsWith(mo)).sort();
        cont.innerHTML = `<table class="w-full text-left text-xs">
          <thead><tr class="bg-slate-50 dark:bg-slate-800/70 text-[10px] font-bold uppercase text-slate-500">
            <th class="py-3 px-3 sticky left-0 bg-slate-50 dark:bg-slate-800">Employee</th>
            ${days.map(d => `<th class="py-3 px-2 text-center">${d.slice(8)}</th>`).join('')}
          </tr></thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            ${emps.map(e => `<tr><td class="py-2 px-3 font-semibold sticky left-0 bg-white dark:bg-slate-900">${e.name}</td>
              ${days.map(d => {
                const st = db.Attendance[d]?.[e.id]?.status || '-';
                const c = st === 'Present' ? 'bg-emerald-500 text-white' : st === 'Absent' ? 'bg-rose-500 text-white' : st === 'Late' ? 'bg-orange-500 text-white' : st === 'Leave' ? 'bg-amber-400 text-white' : st === 'Half Day' ? 'bg-sky-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400';
                return `<td class="py-2 px-1 text-center"><span class="inline-block w-6 h-6 leading-6 rounded-md font-bold ${c}" title="${d}: ${st}">${st[0]}</span></td>`;
              }).join('')}
            </tr>`).join('')}
          </tbody></table>`;
      }
    }
    function getWeekDates(ref) {
      const d = new Date(ref + 'T00:00:00');
      const day = d.getDay();
      const start = new Date(d); start.setDate(d.getDate() - day);
      return Array.from({ length: 7 }, (_, i) => { const x = new Date(start); x.setDate(start.getDate() + i); return formatDateStr(x); });
    }
    function setAttField(dk, empId, field, val) {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'edit attendance')) return;
      if (!['status', 'checkIn', 'checkOut', 'remarks'].includes(field)) return;
      if (!db.Employees.some(e => e.id === empId)) return toast('Employee not found.', 'error');
      if (!db.Attendance[dk]) db.Attendance[dk] = {};
      if (!db.Attendance[dk][empId]) db.Attendance[dk][empId] = { status: 'Present', checkIn: '', checkOut: '', remarks: '' };
      db.Attendance[dk][empId][field] = val;
      saveDB();
      if (field === 'status') logAction('Attendance Marked', `${empId} → ${val} (${dk})`);
      renderAttendance();
    }
    function bulkMarkSelected(status) {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'bulk update attendance')) return;
      if (!ALL_STATUSES.includes(status)) return toast('Invalid attendance status.', 'error');
      const dk = document.getElementById('attDateInput').value || getTodayIST();
      const ids = [...document.querySelectorAll('.att-chk:checked')].map(c => c.value);
      if (!ids.length) return toast('Select at least one employee', 'error');
      if (!db.Attendance[dk]) db.Attendance[dk] = {};
      ids.forEach(id => {
        db.Attendance[dk][id] = { status, checkIn: status === 'Absent' ? '' : (status === 'Late' ? '10:00' : '09:00'), checkOut: status === 'Absent' ? '' : '18:00', remarks: `Bulk ${status}` };
      });
      saveDB(); logAction('Bulk Attendance', `Marked ${ids.length} employees ${status} (${dk})`);
      renderAttendance(); toast(`Marked ${ids.length} selected as ${status}`);
    }
    function markAllPresent() {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'mark attendance')) return;
      const dk = document.getElementById('attDateInput').value || getTodayIST();
      if (!db.Attendance[dk]) db.Attendance[dk] = {};
      db.Employees.filter(e => e.status === 'Active').forEach(e => {
        db.Attendance[dk][e.id] = { status: 'Present', checkIn: '09:00', checkOut: '18:00', remarks: '' };
      });
      saveDB(); logAction('Mark All Present', `All active employees marked Present (${dk})`);
      renderAttendance(); toast('All employees marked Present');
    }
    function importAttendanceExcel(e) {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'import attendance')) { e.target.value = ''; return; }
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const wb = XLSX.read(ev.target.result, { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
        let count = 0;
        rows.forEach(r => {
          const empId = String(r.EmployeeID || '').trim();
          const date = String(r.Date || '').trim();
          const status = String(r.Status || 'Present').trim();
          const checkIn = String(r.CheckIn || '').trim();
          const checkOut = String(r.CheckOut || '').trim();
          if (!db.Employees.some(emp => emp.id === empId)) return;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00'))) return;
          if (!ALL_STATUSES.includes(status)) return;
          if ((checkIn && !/^([01]\d|2[0-3]):[0-5]\d$/.test(checkIn)) || (checkOut && !/^([01]\d|2[0-3]):[0-5]\d$/.test(checkOut))) return;
          if (!db.Attendance[date]) db.Attendance[date] = {};
          db.Attendance[date][empId] = { status, checkIn, checkOut, remarks: String(r.Remarks || '').slice(0, 500) };
          count++;
        });
        saveDB(); renderAttendance();
        logAction('Attendance Import', `Imported ${count} attendance records`);
        toast(`Imported ${count} records`);
      };
      reader.readAsArrayBuffer(file);
    }

    // ---------- 5. LEAVE MANAGEMENT ----------
    function setLeaveTab(tab) {
      leaveTab = tab;
      document.querySelectorAll('.leave-tab').forEach(b => {
        b.className = b.dataset.tab === tab ? 'leave-tab px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-navy-900 text-white' : 'leave-tab px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
      });
      renderLeaves();
    }
    function renderLeaves() {
      const cont = document.getElementById('leavesContainer');
      if (leaveTab === 'Balances') {
        cont.innerHTML = `<table class="w-full text-left text-xs">
          <thead><tr class="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500">
            <th class="py-3 px-4">Employee</th>${LEAVE_TYPES.map(t => `<th class="py-3 px-3 text-center">${t.replace(' Leave','')}</th>`).join('')}
          </tr></thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            ${db.Employees.map(e => `<tr><td class="py-3 px-4 font-bold">${e.name} <span class="text-slate-400 font-mono">(${e.id})</span></td>
              ${LEAVE_TYPES.map(t => `<td class="py-3 px-3 text-center font-semibold">${db.LeaveBalances[e.id]?.[t] ?? 0}d</td>`).join('')}
            </tr>`).join('')}
          </tbody></table>`;
        return;
      }
      const list = db.LeaveRequests.filter(l => leaveTab === 'All' || l.status === leaveTab);
      cont.innerHTML = `<table class="w-full text-left text-sm">
        <thead><tr class="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500">
          <th class="py-3 px-4">Employee</th><th class="py-3 px-4">Type</th><th class="py-3 px-4">Dates</th>
          <th class="py-3 px-4">Days</th><th class="py-3 px-4">Reason</th><th class="py-3 px-4">Status</th><th class="py-3 px-4 text-right">Actions</th>
        </tr></thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
          ${list.map(l => {
            const emp = db.Employees.find(e => e.id === l.empId);
            const cls = l.status === 'Approved' ? 'bg-emerald-100 text-emerald-700' : l.status === 'Rejected' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700';
            return `<tr>
              <td class="py-3 px-4 text-xs font-bold">${emp?.name || l.empId}</td>
              <td class="py-3 px-4 text-xs">${l.type}</td>
              <td class="py-3 px-4 text-xs font-mono">${l.startDate} → ${l.endDate}</td>
              <td class="py-3 px-4 text-xs font-bold">${l.days}</td>
              <td class="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">${l.reason}</td>
              <td class="py-3 px-4"><span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${cls}">${l.status}</span></td>
              <td class="py-3 px-4 text-right whitespace-nowrap">
                ${l.status === 'Pending' ? `
                  <button onclick="decideLeave('${l.id}','Approved')" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold mr-1">Approve</button>
                  <button onclick="decideLeave('${l.id}','Rejected')" class="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold">Reject</button>
                ` : '—'}
              </td>
            </tr>`;
          }).join('') || `<tr><td colspan="7" class="py-8 text-center text-slate-400">No leave requests.</td></tr>`}
        </tbody></table>`;
    }
    function openLeaveModal(forSelf = false) {
      document.getElementById('leaveForm').reset();
      const sel = document.getElementById('lvEmpField');
      if (forSelf && currentUser.empId) { sel.value = currentUser.empId; sel.disabled = true; }
      else { sel.disabled = false; }
      document.getElementById('lvStartField').value = getTodayIST();
      document.getElementById('lvEndField').value = getTodayIST();
      openModal('leaveModal');
    }
    document.getElementById('leaveForm').addEventListener('submit', e => {
      e.preventDefault();
      const empId = currentUser.role === 'Employee' ? currentUser.empId : document.getElementById('lvEmpField').value;
      if (!empId || !db.Employees.some(emp => emp.id === empId)) return toast('Select a valid employee.', 'error');
      const type = document.getElementById('lvTypeField').value;
      const startDate = document.getElementById('lvStartField').value;
      const endDate = document.getElementById('lvEndField').value;
      const days = daysBetween(startDate, endDate);
      if (days <= 0) return toast('End date must be on/after start date', 'error');
      const reason = document.getElementById('lvReasonField').value.trim();
      db.LeaveRequests.unshift({ id: 'LV-' + Date.now().toString().slice(-4), empId, type, startDate, endDate, days, reason, status: 'Pending' });
      saveDB(); logAction('Leave Applied', `${empId} applied for ${days}d ${type}`);
      closeModal('leaveModal'); toast('Leave request submitted');
      if (currentView === 'portal') renderPortal(); else renderLeaves();
    });
    function decideLeave(id, decision) {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'approve or reject leave')) return;
      if (!['Approved', 'Rejected'].includes(decision)) return;
      const l = db.LeaveRequests.find(x => x.id === id); if (!l) return;
      l.status = decision;
      if (decision === 'Approved') {
        if (db.LeaveBalances[l.empId] && db.LeaveBalances[l.empId][l.type] !== undefined) {
          db.LeaveBalances[l.empId][l.type] = Math.max(0, db.LeaveBalances[l.empId][l.type] - l.days);
        }
        const cur = new Date(l.startDate + 'T00:00:00'), end = new Date(l.endDate + 'T00:00:00');
        while (cur <= end) {
          const dk = formatDateStr(cur);
          if (!db.Attendance[dk]) db.Attendance[dk] = {};
          db.Attendance[dk][l.empId] = { status: 'Leave', checkIn: '', checkOut: '', remarks: `${l.type}: ${l.reason}` };
          cur.setDate(cur.getDate() + 1);
        }
      }
      saveDB(); logAction(`Leave ${decision}`, `${l.id} (${l.empId})`);
      renderLeaves(); toast(`Leave ${decision}`, 'info');
    }

    // ---------- 6. ABSENCE MANAGEMENT ----------
    function renderAbsences() {
      const dk = document.getElementById('absDateInput').value || getTodayIST();
      const active = db.Employees.filter(e => e.status === 'Active');
      const dayRec = db.Attendance[dk] || {};
      const unmarked = active.filter(e => !dayRec[e.id] || !dayRec[e.id].status);

      document.getElementById('unmarkedList').innerHTML = unmarked.map(e => `
        <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5">${avatarHtml(e, 'w-8 h-8 text-xs')}<div><p class="text-xs font-bold">${e.name}</p><p class="text-[11px] text-slate-500">${e.dept}</p></div></div>
          <button onclick="markOneAbsent('${dk}','${e.id}')" class="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold">Mark Absent</button>
        </div>
      `).join('') || `<p class="text-xs text-emerald-600 font-semibold py-4 text-center"><i class="fa-solid fa-circle-check mr-1"></i>All active employees have attendance records for ${dk}.</p>`;

      const mo = dk.slice(0, 7);
      const dates = Object.keys(db.Attendance).filter(d => d.startsWith(mo)).sort();
      const alerts = [];
      const history = [];
      active.forEach(e => {
        let streak = 0, maxStreak = 0;
        dates.forEach(d => {
          const r = db.Attendance[d]?.[e.id];
          if (r?.status === 'Absent') {
            streak++; maxStreak = Math.max(maxStreak, streak);
            history.push({ date: d, name: e.name, dept: e.dept, remarks: r.remarks || 'Unexcused absence' });
          } else streak = 0;
        });
        if (maxStreak >= 2) alerts.push({ emp: e, maxStreak });
      });

      document.getElementById('consecutiveAbsList').innerHTML = alerts.map(a => `
        <div class="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between">
          <div><p class="text-xs font-bold text-rose-800 dark:text-rose-200">${a.emp.name}</p><p class="text-[11px] text-rose-600">${a.emp.dept}</p></div>
          <span class="px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-bold">${a.maxStreak} Days Consecutive</span>
        </div>
      `).join('') || `<p class="text-xs text-slate-400 py-4 text-center">No consecutive absence alerts this month.</p>`;

      document.getElementById('absHistoryBody').innerHTML = history.reverse().map(h => `
        <tr><td class="py-2.5 px-4 font-mono text-xs">${h.date}</td><td class="py-2.5 px-4 text-xs font-bold">${h.name}</td><td class="py-2.5 px-4 text-xs">${h.dept}</td><td class="py-2.5 px-4 text-xs text-slate-500">${h.remarks}</td></tr>
      `).join('') || `<tr><td colspan="4" class="py-6 text-center text-slate-400 text-xs">No absences recorded this month.</td></tr>`;
    }
    function markOneAbsent(dk, empId) {
      if (!db.Attendance[dk]) db.Attendance[dk] = {};
      db.Attendance[dk][empId] = { status: 'Absent', checkIn: '', checkOut: '', remarks: 'Marked from Absence Manager' };
      saveDB(); logAction('Marked Absent', `${empId} on ${dk}`); renderAbsences(); toast('Marked Absent');
    }
    function markAllUnmarkedAbsent() {
      const dk = document.getElementById('absDateInput').value || getTodayIST();
      if (!db.Attendance[dk]) db.Attendance[dk] = {};
      let n = 0;
      db.Employees.filter(e => e.status === 'Active').forEach(e => {
        if (!db.Attendance[dk][e.id]) { db.Attendance[dk][e.id] = { status: 'Absent', checkIn: '', checkOut: '', remarks: 'Auto-marked unmarked' }; n++; }
      });
      saveDB(); logAction('Bulk Absent', `Marked ${n} unmarked employees absent on ${dk}`); renderAbsences(); toast(`Marked ${n} employees absent`);
    }

    // ---------- 7. CALENDAR VIEW ----------
    function shiftCalendarMonth(delta) {
      calMonth += delta;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      if (calMonth > 11) { calMonth = 0; calYear++; }
      renderCalendar();
    }
    function renderCalendar() {
      const empId = document.getElementById('calEmpFilter').value || 'All';
      const titleDate = new Date(calYear, calMonth, 1);
      document.getElementById('calMonthTitle').textContent = titleDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      const firstDow = titleDate.getDay();
      const daysInMo = new Date(calYear, calMonth + 1, 0).getDate();
      const cells = [];
      for (let i = 0; i < firstDow; i++) cells.push(`<div class="h-20 rounded-xl bg-slate-50/50 dark:bg-slate-800/20"></div>`);

      for (let d = 1; d <= daysInMo; d++) {
        const dt = new Date(calYear, calMonth, d);
        const dk = formatDateStr(dt);
        const isHol = db.Holidays.find(h => h.date === dk);
        const isOff = db.Settings.weeklyOffs.includes(dt.getDay());
        let badge = '';
        if (isHol) badge = `<span class="block mt-1 px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-bold truncate">${isHol.name}</span>`;
        else if (isOff) badge = `<span class="block mt-1 px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold">Off</span>`;
        else if (empId !== 'All') {
          const st = db.Attendance[dk]?.[empId]?.status;
          if (st) badge = `<span class="block mt-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${STATUS_STYLE[st]}">${st}</span>`;
        } else {
          const recs = Object.values(db.Attendance[dk] || {});
          const p = recs.filter(r => r.status === 'Present').length;
          const a = recs.filter(r => r.status === 'Absent').length;
          const lv = recs.filter(r => r.status === 'Leave').length;
          const lt = recs.filter(r => r.status === 'Late').length;
          if (recs.length) badge = `<div class="flex flex-wrap gap-1 mt-1 text-[9px] font-bold">
            ${p ? `<span class="px-1 rounded bg-emerald-500 text-white">P:${p}</span>` : ''}
            ${a ? `<span class="px-1 rounded bg-rose-500 text-white">A:${a}</span>` : ''}
            ${lv ? `<span class="px-1 rounded bg-amber-400 text-white">L:${lv}</span>` : ''}
            ${lt ? `<span class="px-1 rounded bg-orange-500 text-white">Lt:${lt}</span>` : ''}
          </div>`;
        }
        cells.push(`<button onclick="openCalDay('${dk}')" class="h-20 p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-navy-700 text-left flex flex-col justify-start transition ${dk === getTodayIST() ? 'ring-2 ring-blue-500' : ''}">
          <span class="text-xs font-bold">${d}</span>${badge}
        </button>`);
      }
      document.getElementById('calendarGrid').innerHTML = cells.join('');
    }
    function openCalDay(dk) {
      document.getElementById('calDayModalTitle').textContent = `Attendance for ${dk}`;
      const recs = db.Attendance[dk] || {};
      const hol = db.Holidays.find(h => h.date === dk);
      let html = hol ? `<div class="p-3 rounded-xl bg-blue-50 text-blue-800 text-xs font-bold mb-2">Holiday: ${hol.name}</div>` : '';
      html += db.Employees.filter(e => e.status === 'Active').map(e => {
        const r = recs[e.id] || { status: 'Unmarked', checkIn: '-', checkOut: '-' };
        return `<div class="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <div><p class="font-bold">${e.name}</p><p class="text-[11px] text-slate-500">${e.dept} · In: ${r.checkIn || '-'} / Out: ${r.checkOut || '-'}</p></div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_STYLE[r.status] || 'bg-slate-100 text-slate-500'}">${r.status}</span>
        </div>`;
      }).join('');
      document.getElementById('calDayModalBody').innerHTML = html;
      openModal('calDayModal');
    }

    // ---------- 8. REPORTS & EXCEL EXPORT HUB ----------
    const REPORT_DEFS = [
      { key: 'daily', title: 'Daily Attendance Report', icon: 'fa-calendar-day', desc: 'Complete check-in, check-out, hours & status log' },
      { key: 'weekly', title: 'Weekly Attendance Report', icon: 'fa-calendar-week', desc: '7-day attendance summary for filtered staff' },
      { key: 'monthly', title: 'Monthly Attendance Report', icon: 'fa-calendar', desc: 'Present, Absent, Late, Leave, OT & % summary' },
      { key: 'individual', title: 'Individual Employee Report', icon: 'fa-user-clock', desc: 'Day-by-day log for the selected employee' },
      { key: 'employees', title: 'Complete Employee List', icon: 'fa-address-book', desc: 'Full directory with ID, contact, salary & status' },
      { key: 'leaves', title: 'Leave Report', icon: 'fa-plane-departure', desc: 'All leave requests, dates, days & approval status' },
      { key: 'absence', title: 'Absence Report', icon: 'fa-user-xmark', desc: 'All absent dates with remarks & totals' },
      { key: 'department', title: 'Department-wise Report', icon: 'fa-building', desc: 'Aggregated attendance rate per department' },
      { key: 'late', title: 'Late Arrival Report', icon: 'fa-clock', desc: 'Employees who arrived late within date range' }
    ];
    function renderReportsHub() {
      document.getElementById('reportCardsGrid').innerHTML = REPORT_DEFS.map(r => `
        <div class="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col justify-between gap-3">
          <div>
            <div class="w-9 h-9 rounded-xl bg-navy-900 text-white flex items-center justify-center mb-2"><i class="fa-solid ${r.icon} text-sm"></i></div>
            <h4 class="text-sm font-bold">${r.title}</h4>
            <p class="text-[11px] text-slate-500 mt-1">${r.desc}</p>
          </div>
          <div class="flex gap-2 no-print">
            <button onclick="exportReport('${r.key}','xlsx')" class="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"><i class="fa-solid fa-file-excel mr-1"></i>Excel</button>
            <button onclick="exportReport('${r.key}','csv')" class="flex-1 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-bold hover:bg-white dark:hover:bg-slate-700"><i class="fa-solid fa-file-csv mr-1"></i>CSV</button>
          </div>
        </div>
      `).join('');
    }
    function exportReport(type, fmt) {
      if (!requireRole(['Super Admin', 'HR/Admin'], 'export reports')) return;
      const from = document.getElementById('repFromDate')?.value || getTodayIST().slice(0, 7) + '-01';
      const to = document.getElementById('repToDate')?.value || getTodayIST();
      const df = document.getElementById('repDeptFilter')?.value || 'All';
      const ef = document.getElementById('repEmpFilter')?.value || 'All';
      const emps = db.Employees.filter(e => (df === 'All' || e.dept === df) && (ef === 'All' || e.id === ef));
      const dates = Object.keys(db.Attendance).filter(d => d >= from && d <= to).sort();
      let rows = [];

      if (type === 'employees') {
        rows = emps.map(e => ({ ID: e.id, Name: e.name, Phone: e.phone, Email: e.email, Department: e.dept, Designation: e.role, JoiningDate: e.joinDate, SalaryINR: e.salary || '', Address: e.address || '', Status: e.status }));
      } else if (type === 'leaves') {
        rows = db.LeaveRequests.filter(l => emps.some(e => e.id === l.empId)).map(l => ({ ID: l.id, EmployeeID: l.empId, Name: db.Employees.find(e => e.id === l.empId)?.name || '', Type: l.type, StartDate: l.startDate, EndDate: l.endDate, Days: l.days, Reason: l.reason, Status: l.status }));
      } else if (type === 'absence' || type === 'late' || type === 'daily' || type === 'individual' || type === 'weekly') {
        dates.forEach(d => emps.forEach(e => {
          const r = db.Attendance[d]?.[e.id];
          if (!r) return;
          if (type === 'absence' && r.status !== 'Absent') return;
          if (type === 'late' && r.status !== 'Late') return;
          const h = calcHours(r.checkIn, r.checkOut);
          rows.push({ Date: d, EmployeeID: e.id, Name: e.name, Department: e.dept, CheckIn: r.checkIn || '-', CheckOut: r.checkOut || '-', WorkingHours: h.total, OvertimeHours: h.overtime, Status: r.status, Remarks: r.remarks || '' });
        }));
      } else if (type === 'monthly') {
        rows = emps.map(e => {
          let p = 0, a = 0, lt = 0, hd = 0, lv = 0, ot = 0;
          dates.forEach(d => {
            const r = db.Attendance[d]?.[e.id]; if (!r) return;
            if (r.status === 'Present') p++; else if (r.status === 'Absent') a++; else if (r.status === 'Late') lt++; else if (r.status === 'Half Day') hd++; else if (r.status === 'Leave') lv++;
            ot += calcHours(r.checkIn, r.checkOut).overtime;
          });
          const tot = p + a + lt + hd + lv;
          return { EmployeeID: e.id, Name: e.name, Department: e.dept, Present: p, Late: lt, HalfDay: hd, Leave: lv, Absent: a, OvertimeHrs: +ot.toFixed(2), AttendancePct: tot ? Math.round(((p + lt + hd * 0.5) / tot) * 100) + '%' : '0%' };
        });
      } else if (type === 'department') {
        rows = db.Departments.map(dept => {
          const dEmps = emps.filter(e => e.dept === dept);
          let p = 0, a = 0, poss = 0;
          dates.forEach(d => dEmps.forEach(e => {
            const r = db.Attendance[d]?.[e.id]; if (!r) return;
            poss++;
            if (r.status === 'Present' || r.status === 'Late') p++;
            if (r.status === 'Absent') a++;
          }));
          return { Department: dept, Employees: dEmps.length, PresentDays: p, AbsentDays: a, AttendancePct: poss ? Math.round((p / poss) * 100) + '%' : '0%' };
        });
      }

      if (!rows.length) return toast('No data matching filters to export', 'error');
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, type.toUpperCase().slice(0, 30));
      XLSX.writeFile(wb, `SmartAttend_${type}_${getTodayIST()}.${fmt}`);
      logAction('Report Exported', `${type} report exported as .${fmt}`);
      toast(`Exported ${type}.${fmt}`);
    }

    // ---------- 9. ACTIVITY LOGS ----------
    function renderLogs() {
      document.getElementById('logsTableBody').innerHTML = db.ActivityLogs.map(l => `
        <tr><td class="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap">${l.time}</td>
        <td class="py-2.5 px-4 text-xs font-bold">${l.user}</td>
        <td class="py-2.5 px-4 text-xs"><span class="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold">${l.role}</span></td>
        <td class="py-2.5 px-4 text-xs font-semibold text-navy-800 dark:text-blue-400">${l.action}</td>
        <td class="py-2.5 px-4 text-xs text-slate-500">${l.details}</td></tr>
      `).join('');
    }
    function clearLogsConfirm() {
      if (!requireRole(['Super Admin'], 'clear activity logs')) return;
      confirmAction('Clear Activity Logs?', 'Delete all audit log entries permanently?', () => {
        db.ActivityLogs = []; saveDB(); renderLogs(); toast('Logs cleared', 'info');
      });
    }

    // ---------- 10. SETTINGS & BACKUPS ----------
    function renderSettings() {
      document.getElementById('setShiftStart').value = db.Settings.shiftStart;
      document.getElementById('setGraceMins').value = db.Settings.lateGraceMins;
      document.getElementById('setFullDayHrs').value = db.Settings.fullDayHours;
      document.getElementById('setHalfDayHrs').value = db.Settings.halfDayHours;
      document.getElementById('setWeeklyOffToggles').innerHTML = DAY_NAMES.map((name, i) => {
        const on = db.Settings.weeklyOffs.includes(i);
        return `<button onclick="toggleWeeklyOff(${i})" class="px-3 py-1.5 rounded-xl text-xs font-bold border ${on ? 'bg-navy-900 text-white border-navy-900' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'}">${name}</button>`;
      }).join('');
      document.getElementById('deptListChips').innerHTML = db.Departments.map(d => `
        <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold">${d}
          <button onclick="removeDept('${d}')" class="text-rose-500 hover:text-rose-700"><i class="fa-solid fa-xmark"></i></button>
        </span>
      `).join('');
      document.getElementById('holidayListWrap').innerHTML = db.Holidays.sort((a, b) => a.date.localeCompare(b.date)).map(h => `
        <div class="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs">
          <span><span class="font-mono font-bold mr-2">${h.date}</span>${h.name}</span>
          <button onclick="removeHoliday('${h.date}')" class="text-rose-500"><i class="fa-solid fa-trash-can"></i></button>
        </div>
      `).join('');
    }
    function saveOfficeSettings() {
      if (!requireRole(['Super Admin'], 'change office settings')) return;
      db.Settings.shiftStart = document.getElementById('setShiftStart').value;
      db.Settings.lateGraceMins = Number(document.getElementById('setGraceMins').value);
      db.Settings.fullDayHours = Number(document.getElementById('setFullDayHrs').value);
      db.Settings.halfDayHours = Number(document.getElementById('setHalfDayHrs').value);
      saveDB(); logAction('Settings Updated', 'Office timings & rules updated'); toast('Settings saved');
    }
    function toggleWeeklyOff(day) {
      if (!requireRole(['Super Admin'], 'change weekly offs')) return;
      if (!Number.isInteger(day) || day < 0 || day > 6) return;
      const idx = db.Settings.weeklyOffs.indexOf(day);
      if (idx > -1) db.Settings.weeklyOffs.splice(idx, 1); else db.Settings.weeklyOffs.push(day);
      saveDB(); renderSettings();
    }
    function addDepartment() {
      if (!requireRole(['Super Admin'], 'manage departments')) return;
      const n = document.getElementById('newDeptName').value.trim(); if (!n || db.Departments.includes(n)) return;
      db.Departments.push(n); document.getElementById('newDeptName').value = '';
      saveDB(); syncAllDropdowns(); renderSettings(); toast('Department added');
    }
    function removeDept(name) {
      if (!requireRole(['Super Admin'], 'manage departments')) return;
      confirmAction('Delete Department?', `Remove ${name}?`, () => {
        db.Departments = db.Departments.filter(d => d !== name); saveDB(); syncAllDropdowns(); renderSettings();
      });
    }
    function addHoliday() {
      if (!requireRole(['Super Admin'], 'manage holidays')) return;
      const date = document.getElementById('newHolDate').value, name = document.getElementById('newHolName').value.trim();
      if (!date || !name) return toast('Enter date and name', 'error');
      db.Holidays.push({ date, name }); document.getElementById('newHolName').value = '';
      saveDB(); renderSettings(); toast('Holiday added');
    }
    function removeHoliday(date) {
      if (!requireRole(['Super Admin'], 'manage holidays')) return;
      db.Holidays = db.Holidays.filter(h => h.date !== date); saveDB(); renderSettings();
    }
    function exportJsonBackup() {
      if (!requireRole(['Super Admin'], 'export backups')) return;
      const safeBackup = JSON.parse(JSON.stringify(db));
      safeBackup.Users = (safeBackup.Users || []).map(({ password, ...user }) => user);
      const blob = new Blob([JSON.stringify(safeBackup, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `SmartAttend_Backup_${getTodayIST()}.json`; a.click();
      logAction('Backup Exported', 'Full JSON database backup downloaded'); toast('JSON backup downloaded');
    }
    function restoreJsonBackup(e) {
      if (!requireRole(['Super Admin'], 'restore backups')) return;
      const file = e.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || !Array.isArray(parsed.Employees) || !parsed.Attendance || typeof parsed.Attendance !== 'object' || !Array.isArray(parsed.LeaveRequests) || !Array.isArray(parsed.Departments)) throw new Error('Invalid backup');
          const currentUsers = Array.isArray(db.Users) ? db.Users : [];
          const backupUsers = Array.isArray(parsed.Users) ? parsed.Users : [];
          parsed.Users = backupUsers.map(u => {
            const existing = currentUsers.find(x => (u.empId && x.empId === u.empId) || x.email.toLowerCase() === String(u.email || '').toLowerCase());
            return existing ? { ...u, password: existing.password } : null;
          }).filter(Boolean);
          if (!parsed.Users.some(u => u.email === currentUser?.email)) throw new Error('Backup does not match current account');
          db = parsed; saveDB(); syncAllDropdowns(); renderSettings();
          toast('Database restored successfully!');
        } catch (err) { toast('Invalid JSON backup file', 'error'); }
      };
      reader.readAsText(file);
    }
    function resetDatabaseConfirm() {
      if (!requireRole(['Super Admin'], 'reset the database')) return;
      confirmAction('Reset Entire Database?', 'This will overwrite all current records with default seed data.', () => {
        db = seedDatabase(); saveDB(); syncAllDropdowns(); renderSettings(); toast('Database reset to seed data', 'info');
      });
    }

    // ---------- 11. EMPLOYEE PORTAL ----------
    function renderPortal() {
      const empId = currentUser.empId || db.Employees[0]?.id;
      const emp = db.Employees.find(e => e.id === empId); if (!emp) return;
      document.getElementById('portalAvatar').innerHTML = emp.photo ? `<img src="${emp.photo}" class="w-full h-full object-cover"/>` : getInitials(emp.name);
      document.getElementById('portalName').textContent = emp.name;
      document.getElementById('portalMeta').textContent = `${emp.id} · ${emp.role} · ${emp.dept} · ${emp.phone}`;

      const curMo = getTodayIST().slice(0, 7);
      const dates = Object.keys(db.Attendance).filter(d => d.startsWith(curMo)).sort().reverse();
      let p = 0, a = 0, lt = 0, lv = 0;
      const rows = dates.map(d => {
        const r = db.Attendance[d]?.[empId]; if (!r) return '';
        if (r.status === 'Present') p++; else if (r.status === 'Absent') a++; else if (r.status === 'Late') lt++; else if (r.status === 'Leave') lv++;
        const h = calcHours(r.checkIn, r.checkOut);
        return `<tr><td class="py-2.5 px-4 font-mono text-xs">${d}</td><td class="py-2.5 px-4 text-xs">${r.checkIn || '-'}</td><td class="py-2.5 px-4 text-xs">${r.checkOut || '-'}</td>
          <td class="py-2.5 px-4 text-xs font-semibold">${h.total}h</td><td class="py-2.5 px-4 text-xs text-emerald-600 font-semibold">${h.overtime}h</td>
          <td class="py-2.5 px-4"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_STYLE[r.status] || ''}">${r.status}</span></td>
          <td class="py-2.5 px-4 text-xs text-slate-500">${r.remarks || ''}</td></tr>`;
      }).join('');
      const tot = p + a + lt + lv;
      const pct = tot ? Math.round(((p + lt) / tot) * 100) : 0;

      document.getElementById('portalKpis').innerHTML = `
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4"><p class="text-[11px] font-bold text-slate-500 uppercase">Attendance %</p><p class="text-2xl font-extrabold text-navy-900 dark:text-blue-400 mt-1">${pct}%</p></div>
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4"><p class="text-[11px] font-bold text-slate-500 uppercase">Present</p><p class="text-2xl font-extrabold text-emerald-600 mt-1">${p}</p></div>
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4"><p class="text-[11px] font-bold text-slate-500 uppercase">Late</p><p class="text-2xl font-extrabold text-orange-600 mt-1">${lt}</p></div>
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4"><p class="text-[11px] font-bold text-slate-500 uppercase">Leave</p><p class="text-2xl font-extrabold text-amber-600 mt-1">${lv}</p></div>
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4"><p class="text-[11px] font-bold text-slate-500 uppercase">Absent</p><p class="text-2xl font-extrabold text-rose-600 mt-1">${a}</p></div>
      `;
      document.getElementById('portalBalances').innerHTML = Object.entries(db.LeaveBalances[empId] || {}).map(([k, v]) => `
        <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"><p class="text-[11px] text-slate-500 truncate">${k}</p><p class="text-lg font-extrabold mt-0.5">${v}d</p></div>
      `).join('');
      document.getElementById('portalLeavesList').innerHTML = db.LeaveRequests.filter(l => l.empId === empId).map(l => `
        <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 flex items-center justify-between text-xs">
          <div><p class="font-bold">${l.type} (${l.days}d)</p><p class="text-[11px] text-slate-500">${l.startDate} → ${l.endDate}</p></div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${l.status === 'Approved' ? 'bg-emerald-100 text-emerald-700' : l.status === 'Rejected' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}">${l.status}</span>
        </div>
      `).join('') || `<p class="text-xs text-slate-400">No leave requests yet.</p>`;
      document.getElementById('portalAttBody').innerHTML = rows || `<tr><td colspan="7" class="py-6 text-center text-slate-400 text-xs">No records found.</td></tr>`;
    }
    function openPortalProfileEdit() {
      const emp = db.Employees.find(e => e.id === currentUser.empId); if (!emp) return;
      document.getElementById('pePhone').value = emp.phone;
      document.getElementById('peEmail').value = emp.email;
      document.getElementById('peAddress').value = emp.address || '';
      openModal('portalEditModal');
    }
    document.getElementById('portalEditForm').addEventListener('submit', e => {
      e.preventDefault();
      const emp = db.Employees.find(x => x.id === currentUser.empId); if (!emp) return;
      const newEmail = document.getElementById('peEmail').value.trim().toLowerCase();
      if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return toast('Enter a valid email address.', 'error');
      if (db.Users.some(u => u.email.toLowerCase() === newEmail && u.empId !== emp.id)) return toast('That email is already used by another account.', 'error');
      const linkedUser = db.Users.find(u => u.empId === emp.id);
      if (!linkedUser) return toast('Your login account could not be found. Contact HR.', 'error');
      emp.phone = document.getElementById('pePhone').value.trim();
      emp.email = newEmail;
      linkedUser.email = newEmail;
      currentUser.email = newEmail;
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
      emp.address = document.getElementById('peAddress').value.trim();
      saveDB(); logAction('Profile Updated', `${emp.name} updated contact info`);
      closeModal('portalEditModal'); renderPortal(); toast('Personal details updated');
    });
    function exportOwnReport() {
      const empId = currentUser.empId;
      const rows = Object.keys(db.Attendance).sort().map(d => {
        const r = db.Attendance[d]?.[empId]; if (!r) return null;
        const h = calcHours(r.checkIn, r.checkOut);
        return { Date: d, CheckIn: r.checkIn || '-', CheckOut: r.checkOut || '-', Hours: h.total, Overtime: h.overtime, Status: r.status, Remarks: r.remarks || '' };
      }).filter(Boolean);
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'MyAttendance');
      XLSX.writeFile(wb, `My_Attendance_${empId}.xlsx`);
      toast('Downloaded your attendance report');
    }

    // ---------- Boot ----------
    applySavedTheme();
    updateClocks();
    setInterval(updateClocks, 1000);
    if (currentUser) initAppForUser();