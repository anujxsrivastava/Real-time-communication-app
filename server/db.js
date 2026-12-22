const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(process.env.RTC_DB_PATH || path.join(__dirname, 'db.sqlite'));

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
`;

db.exec(schema);

const createUser = db.prepare(`INSERT INTO users (id, name, email, password) VALUES (?, ?, ?, ?)`);
const findUserByEmail = db.prepare(`SELECT id, name, email, password FROM users WHERE email = ?`);
const findUserById = db.prepare(`SELECT id, name, email FROM users WHERE id = ?`);

module.exports = {
  createUser: (user) => {
    createUser.run(user.id, user.name, user.email, user.password);
    return user;
  },
  findUserByEmail: (email) => findUserByEmail.get(email),
  findUserById: (id) => findUserById.get(id),
  close: () => db.close()
};
