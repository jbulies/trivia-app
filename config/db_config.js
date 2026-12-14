// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

const mysql = require('mysql2/promise');

// MySQL connection pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'trivia_db',
  charset: 'utf8mb4',       // Any character (accents, emoji, etc.)
  waitForConnections: true, // Wait when no connection is available
  connectionLimit: 10,      // Maximum connections in the pool
  queueLimit: 0             // No limit on queued requests
});

// Test the connection when the application starts
pool.query('SELECT 1')
  .then(() => {
    console.log('Connected to the database.');
  })
  .catch((err) => {
    console.error('Could not connect to the database:', err.message);
  });

module.exports = pool;
