-- SPDX-FileCopyrightText: 2026 jbulies
-- SPDX-License-Identifier: AGPL-3.0-or-later

-- Crear la base de datos si no existe 
CREATE DATABASE IF NOT EXISTS trivia_db
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Usar la base de datos recién creada
USE trivia_db;

-- Crear la tabla users si no existe (con cambios si es necesario)
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    first_name VARCHAR(255) NOT NULL,
    last_name VARCHAR(255) NOT NULL,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE, -- Columna para rol de administrador
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP -- Columna para fecha de creación
);

-- Juegos: cada usuario puede tener varios (uno por asignatura, encuentro, etc.)
-- mode: 'levels' = por niveles (cada equipo tiene su grupo de preguntas)
--       'shared' = banco común (todos los equipos responden de las mismas preguntas)
--       'individual' = seminarios y evaluaciones orales: sin equipos; questions_per_team es
--                      el número máximo de preguntas del juego
CREATE TABLE IF NOT EXISTS games (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    mode ENUM('levels', 'shared', 'individual') NOT NULL DEFAULT 'levels',
    questions_per_team TINYINT UNSIGNED NOT NULL DEFAULT 12,
    question_seconds SMALLINT UNSIGNED NOT NULL DEFAULT 60, -- tiempo para responder cada pregunta
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_games_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Equipos de cada juego (de 2 a 4), en orden de posición
CREATE TABLE IF NOT EXISTS game_teams (
    game_id INT NOT NULL,
    position TINYINT UNSIGNED NOT NULL,
    name VARCHAR(50) NOT NULL,
    color VARCHAR(20) NOT NULL, -- amarillo, rojo, azul o morado
    PRIMARY KEY (game_id, position),
    CONSTRAINT fk_game_teams_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
);

-- Preguntas de cada juego
-- group_id: equipo al que pertenece la pregunta (por niveles); en el banco común siempre 1
-- number: posición de la pregunta dentro de su grupo (1, 2, 3...)
CREATE TABLE IF NOT EXISTS questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    game_id INT NOT NULL,
    group_id TINYINT UNSIGNED NOT NULL,
    number INT NOT NULL,
    question TEXT NOT NULL,
    image VARCHAR(255), -- Nombre del archivo de imagen en assets/img
    answer TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_questions_position (game_id, group_id, number),
    CONSTRAINT fk_questions_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
);

-- Crear la tabla sessions si no existe
CREATE TABLE IF NOT EXISTS sessions (
    session_id VARCHAR(128) NOT NULL PRIMARY KEY,
    expires INT(11) UNSIGNED NOT NULL,
    data TEXT NOT NULL
);

-- Insertar un usuario por defecto (admin)
-- Es necesario usar la función de hash adecuada según el SGBD que estés utilizando (ej. SHA2 para MySQL)

-- Contraseña en hash para admin123 con saltRounds = 10
INSERT IGNORE INTO users (username, password, first_name, last_name, is_admin)
VALUES ('admin', '$2b$10$4MehnNZjE/MjH7Oz6jMOx.ERfJ0pTZcSr3fNHklGA6jaYyB.Bw.ri', 'System', 'Administrator', TRUE);

-- Juego por defecto del administrador (por niveles, 3 equipos)
INSERT INTO games (user_id, name)
SELECT u.id, 'Mi juego' FROM users u
WHERE u.username = 'admin' AND NOT EXISTS (SELECT 1 FROM games g WHERE g.user_id = u.id);

INSERT INTO game_teams (game_id, position, name, color)
SELECT g.id, t.position, t.name, t.color
FROM games g
JOIN users u ON u.id = g.user_id AND u.username = 'admin'
CROSS JOIN (
    SELECT 1 AS position, 'Equipo Amarillo' AS name, 'amarillo' AS color
    UNION ALL SELECT 2, 'Equipo Rojo', 'rojo'
    UNION ALL SELECT 3, 'Equipo Azul', 'azul'
) t
WHERE NOT EXISTS (SELECT 1 FROM game_teams x WHERE x.game_id = g.id);
