import express from 'express';
import exphbs from 'express-handlebars';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import 'dotenv/config';
import Handlebars from 'handlebars';
import { mlog } from './vendor/logs.js';
import * as db from './vendor/db.mjs';
import { registerHelpers } from './vendor/hlp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

process.on('uncaughtException', (err) => {
    mlog('Критическая ошибка! ', err.stack);
});

const app = express();

const hbs = exphbs.create({
  defaultLayout: 'main',
  extname: 'hbs',
});

registerHelpers(hbs);
hbs.handlebars.registerHelper('includes', (array, value) => {
  return Array.isArray(array) && array.includes(value);
});
hbs.handlebars.registerHelper('eq', (a, b) => a === b);

app.engine('hbs', hbs.engine);
app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: false,
    httpOnly: true,
  },
}));

function checkAdmin(req, res, next) {
  if (req.session.user?.role !== 'admin') {
    return res.status(403).send('Доступ запрещён');
  }
  next();
}

function checkUser(req, res, next) {
  if (req.session.user?.role !== 'user') {
    return res.status(403).send('Доступ запрещён');
  }
  next();
}


app.use((req, res, next) => {
  if (req.path === '/login' || req.session.uid) return next();
  res.redirect('/login');
});

app.get('/', (req, res) => {
  if (req.session.roles === 'admin') {
    return res.redirect('/requests');
  }
  return res.redirect('/user');
});

app.get('/login', (req, res) => {
  res.render('login', { layout: false, error: req.query.error });
});

app.post('/login', async (req, res) => {
  const { login, password } = req.body;
  const user = await db.findUser(login, password);

  if (!user) return res.redirect('/login?error=auth_failed');

  req.session.user = user;
  req.session.uid = user.id;
  req.session.name = user.name;
  req.session.roles = user.role;

  mlog(`Пользователь вошел: ${user.name}`);
  res.redirect(user.role === 'admin' ? '/requests' : '/user');
});

app.get('/user', checkUser, async (req, res) => {
  const requests = await db.getUserRequests(req.session.uid);
  res.render('user/index', {
    title: 'Мои заявки',
    requests,
    name: req.session.name,
    roles: req.session.roles,
  });
});

app.get('/create', checkUser, (req, res) => {
  res.render('user/create', {
    title: 'Создание заявки',
    name: req.session.name,
    roles: req.session.roles,
  });
});

app.post('/create', checkUser, async (req, res) => {
  await db.createRequest(req.session.uid, req.body);
  req.session.success = 'Заявка создана';
  res.redirect('/user');
});

app.get('/edit', checkUser, async (req, res) => {
  const request = await db.getRequestIfOwned(req.query.id, req.session.uid);
  if (!request) return res.status(404).send('Заявка не найдена');
  res.render('user/edit', {
    title: 'Редактирование заявки',
    request,
    name: req.session.name,
    roles: req.session.roles,
  });
});

app.post('/edit', async (req, res) => {
  const { id, ...data } = req.body;
  await db.updateRequestIfOwned(id, req.session.uid, data);
  res.redirect('/user');
});

app.post('/delete', async (req, res) => {
  const { id } = req.body;
  await db.deleteRequestIfOwned(id, req.session.uid);
  res.redirect('/user');
});


app.get('/requests', checkAdmin, async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.user_id) filter.user_id = req.query.user_id;

  const [allRequests, users] = await Promise.all([
    db.getAllRequests(filter),
    db.getUsersWithStats(),
  ]);

  let totalSum = 0;
const budgetByStatus = {};
const today = new Date().toISOString().split('T')[0];

for (const r of allRequests) {
  const amount = r.quantity * r.price;
  totalSum += amount;

  if (!budgetByStatus[r.status]) {
    budgetByStatus[r.status] = 0;
  }
  budgetByStatus[r.status] += amount;
}

  res.render('admin/requests', {
    title: 'Список заявок',
    allRequests,
    users,
    name: req.session.name,
    roles: req.session.roles,
    currentFilter: filter,
    totalSum,
    budgetByStatus,
    todayISO: today
  });
});

app.get('/requests/edit', async (req, res) => {
  const request = await db.getRequestById(req.query.id);
  if (!request) return res.status(404).send('Заявка не найдена');
  res.render('admin/edit', {  
    title: 'Редактирование заявки',
    request,
    statuses: ['На рассмотрении', 'Закупаем', 'Ждём поставку', 'Готово к получению', 'Получен', 'Пауза', 'Отклонено'],
    name: req.session.name,
    roles: req.session.roles
  });
});

app.post('/requests/update/:id', async (req, res) => {
  await db.updateRequestFull(req.params.id, req.body);
  res.redirect('/requests');
});

app.post('/requests/partial-update/:id', async (req, res) => {
  await db.updatePartialRequest(req.params.id, req.body);
  res.redirect('/requests');
});


app.get('/archive', checkAdmin, async (req, res) => {
  const archive = await db.getArchiveRequests();
  res.render('admin/archive', {
    title: 'Архив заявок',
    archive,
    name: req.session.name,
    roles: req.session.roles,
  });
});
app.post('/requests/:id/unarchive', async (req, res) => {
  await db.unarchiveRequest(req.params.id);
  res.redirect('/archive');
});


app.get('/users', checkAdmin, async (req, res) => {
  const users = await db.getUsersWithStats();
  res.render('admin/users', {
    title: 'База пользователей',
    users,
    name: req.session.name,
    roles: req.session.roles,
  });
});

app.get('/users/:id', async (req, res) => {
  const requests = await db.getRequestsByUser(req.params.id);
  res.render('admin/user-requests', {
    title: 'Заявки пользователя',
    requests,
    name: req.session.name,
    roles: req.session.roles,
  });
});

app.post('/users/:id/update', async (req, res) => {
  await db.updateUser(req.params.id, req.body);
  res.redirect('/users');
});

app.post('/users/:id/delete', async (req, res) => {
  await db.deleteUser(req.params.id);
  res.redirect('/users');
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

app.listen(PORT, () => mlog(`Сервер запущен на порту ${PORT}`));
