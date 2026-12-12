// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

const mysql = require('mysql2/promise');

// Pool de conexiones a MySQL
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'trivia_db',
  charset: 'utf8mb4',       // Admite cualquier carácter (acentos, emojis, etc.)
  waitForConnections: true, // Esperar si no hay conexiones disponibles
  connectionLimit: 10,      // Límite de conexiones en el pool
  queueLimit: 0             // No limitar la cola de solicitudes
});

// Probar la conexión al iniciar la aplicación
pool.query('SELECT 1')
  .then(() => {
    console.log('Conexión exitosa al pool de bases de datos.');
  })
  .catch((err) => {
    console.error('Error al conectar al pool de bases de datos:', err.message);
  });

module.exports = pool;
