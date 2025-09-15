import mysql from 'mysql2/promise';
import 'dotenv/config';
import { mlog } from './logs.js';

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  port: process.env.DB_PORT,
  charset: process.env.DB_CHARSET,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

const connection = await pool.getConnection();
mlog('Успешное подключение к базе данных');
connection.release();

export async function findUser(login, password) {
  const [rows] = await pool.query(
    'SELECT * FROM users WHERE login = ? AND password = ?',
    [login, password]
  );
  return rows[0] || null;
}

export async function getUserRequests(userId) {
  const [rows] = await pool.query(
    'SELECT * FROM requests WHERE user_id = ? AND archived = 0 ORDER BY created_at DESC',
    [userId]
  );
  return rows;
}

export async function createRequest(userId, data) {
  const { title, quantity, price, link, desired_date } = data;
  const [result] = await pool.query(
    `INSERT INTO requests SET
     user_id = ?, title = ?, quantity = ?, price = ?,
     link = ?, desired_date = ?, status = 'На рассмотрении',
     archived = 0, created_at = NOW(), updated_at = NOW()`,
    [userId, title, quantity, price, link, desired_date]
  );
  return result.insertId;
}

export async function getRequestIfOwned(id, userId) {
  const [rows] = await pool.query(
    'SELECT * FROM requests WHERE id = ? AND user_id = ?',
    [id, userId]
  );
  return rows[0] || null;
}

export async function deleteRequestIfOwned(id, userId) {
  await pool.query(
    'DELETE FROM requests WHERE id = ? AND user_id = ?',
    [id, userId]
  );
}

export async function updateRequestIfOwned(id, userId, data) {
  const { title = '', quantity, price, link, desired_date } = data;
  await pool.query(
    `UPDATE requests SET
     title = ?, quantity = ?, price = ?, link = ?, desired_date = ?, updated_at = NOW()
     WHERE id = ? AND user_id = ?`,
    [title, quantity, price, link, desired_date, id, userId]
  );
}

export async function getAllRequests(filter = {}) {
  let sql = `
    SELECT r.*, u.name AS user_name
    FROM requests r
    JOIN users u ON r.user_id = u.id
    WHERE r.archived = 0
  `;
  const params = [];

  if (filter.status) {
    sql += ' AND r.status = ?';
    params.push(filter.status);
  }

  if (filter.user_id) {
    sql += ' AND r.user_id = ?';
    params.push(filter.user_id);
  }

  sql += ' ORDER BY r.created_at DESC';

  const [rows] = await pool.query(sql, params);
  return rows;
}

export async function updateRequestFull(id, data) {
  const {
    title,
    quantity,
    price,
    link,
    desired_date,
    delivery_date,
    status,
    comment
  } = data;

  const updates = [];
  const values = [];

  if (title !== undefined) {
    if (!title.trim()) throw new Error('Название не должно быть пустым');
    updates.push('title = ?');
    values.push(title);
  }

  if (title.length > 255) {
  throw new Error('Название слишком длинное');
  }

  if (quantity !== undefined) {
    if (quantity <= 0) throw new Error('Количество должно быть больше 0');
    updates.push('quantity = ?');
    values.push(quantity);
  }

  if (price !== undefined) {
    if (price <= 0) throw new Error('Цена должна быть больше 0');
    updates.push('price = ?');
    values.push(price);
  }

  if (link !== undefined) {
    updates.push('link = ?');
    values.push(link);
  }

  if (desired_date !== undefined) {
    updates.push('desired_date = ?');
    values.push(desired_date?.trim() === '' ? null : desired_date);
  }

  if (delivery_date !== undefined) {
    updates.push('delivery_date = ?');
    values.push(delivery_date?.trim() === '' ? null : delivery_date);
  }

  if (status !== undefined) {
    updates.push('status = ?');
    values.push(status);

    if (status === 'Получен' || status === 'Отклонено') {
      updates.push('archived = 1');
    }
  }

  if ((status !== 'На рассмотрении') && (!delivery_date || delivery_date.trim() === '')) {
  throw new Error('Дата поставки обязательна для выбранного статуса');
  }

  if (comment !== undefined) {
    updates.push('comment = ?');
    values.push(comment);
  }

  updates.push('updated_at = NOW()');
  values.push(id);

  if (updates.length === 1) return; 

  const sql = `UPDATE requests SET ${updates.join(', ')} WHERE id = ?`;
  await pool.query(sql, values);
}


export async function updatePartialRequest(id, data) {
  const fields = [];
  const values = [];

  for (const [key, value] of Object.entries(data)) {
    fields.push(`${key} = ?`);
    values.push(value);
  }

  if (!fields.length) return;

  if (data.status === 'Получен'||data.status === 'Отклонено') {
    fields.push('archived = ?');
    values.push(1);
  }

  fields.push('updated_at = NOW()');
  values.push(id);

  const sql = `UPDATE requests SET ${fields.join(', ')} WHERE id = ?`;
  await pool.query(sql, values);
}


export async function getArchiveRequests() {
  const [rows] = await pool.query(`
    SELECT r.*, u.name AS user_name
    FROM requests r
    JOIN users u ON r.user_id = u.id
    WHERE r.archived = 1
    ORDER BY r.updated_at DESC
`);
  return rows;
}

export async function unarchiveRequest(id) {
  const [rows] = await pool.query('SELECT status FROM requests WHERE id = ?', [id]);
  const currentStatus = rows[0]?.status;


  const newStatus = (currentStatus === 'Получен' || currentStatus === 'Отклонено')
    ? 'Пауза'
    : currentStatus;

  await pool.query(
    'UPDATE requests SET archived = 0, status = ?, updated_at = NOW() WHERE id = ?',
    [newStatus, id]
  );
}


export async function getUsersWithStats() {
  const [rows] = await pool.query(`
    SELECT users.id, users.login, users.name, users.role,
           COUNT(r.id) AS request_count
    FROM users
    LEFT JOIN requests r ON users.id = r.user_id
    GROUP BY users.id
  `);
  return rows;
}

export async function getRequestsByUser(userId) {
  const [rows] = await pool.query(
    'SELECT * FROM requests WHERE user_id = ? AND archived = 0 ORDER BY created_at DESC',
    [userId]
  );
  return rows;
}

export async function getRequestById(id) {
  const [rows] = await pool.query('SELECT * FROM requests WHERE id = ?', [id]);
  return rows[0];
}

export async function updateUser(userId, data) {
  const { name, login, password } = data;
  await pool.query(
    'UPDATE users SET name = ?, login = ?, password = ? WHERE id = ?',
    [name, login, password, userId]
  );
}

export async function deleteUser(userId) {
  await pool.query(
    'DELETE FROM users WHERE id = ?',
    [userId]
  );
}
