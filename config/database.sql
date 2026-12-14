-- SPDX-FileCopyrightText: 2026 jbulies
-- SPDX-License-Identifier: AGPL-3.0-or-later

-- Create the database if it does not exist
CREATE DATABASE IF NOT EXISTS trivia_db
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Use the new database
USE trivia_db;

-- Users
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    first_name VARCHAR(255) NOT NULL,
    last_name VARCHAR(255) NOT NULL,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE, -- Administrator role
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP -- Creation date
);

-- Games: each user can have several (one per subject, contest, etc.)
-- mode: 'levels' = by level (each team has its own group of questions)
--       'shared' = shared bank (all teams answer from the same questions)
--       'individual' = seminars and oral assessments: no teams; questions_per_team is
--                      the maximum number of questions in the game
CREATE TABLE IF NOT EXISTS games (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    mode ENUM('levels', 'shared', 'individual') NOT NULL DEFAULT 'levels',
    questions_per_team TINYINT UNSIGNED NOT NULL DEFAULT 12,
    question_seconds SMALLINT UNSIGNED NOT NULL DEFAULT 60, -- time to answer each question
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_games_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Teams of each game (2 to 4), in position order
CREATE TABLE IF NOT EXISTS game_teams (
    game_id INT NOT NULL,
    position TINYINT UNSIGNED NOT NULL,
    name VARCHAR(50) NOT NULL,
    color VARCHAR(20) NOT NULL, -- color key: amarillo (yellow), rojo (red), azul (blue) or morado (purple)
    PRIMARY KEY (game_id, position),
    CONSTRAINT fk_game_teams_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
);

-- Questions of each game
-- group_id: team the question belongs to (by level); always 1 in the shared bank and individual modes
-- number: position of the question within its group (1, 2, 3...)
CREATE TABLE IF NOT EXISTS questions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    game_id INT NOT NULL,
    group_id TINYINT UNSIGNED NOT NULL,
    number INT NOT NULL,
    question TEXT NOT NULL,
    image VARCHAR(255), -- Image file name in assets/img
    answer TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_questions_position (game_id, group_id, number),
    CONSTRAINT fk_questions_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
);

-- Sessions
CREATE TABLE IF NOT EXISTS sessions (
    session_id VARCHAR(128) NOT NULL PRIMARY KEY,
    expires INT(11) UNSIGNED NOT NULL,
    data TEXT NOT NULL
);

-- Default administrator: user admin, password admin123 (bcrypt hash, 10 salt rounds)
INSERT IGNORE INTO users (username, password, first_name, last_name, is_admin)
VALUES ('admin', '$2b$10$4MehnNZjE/MjH7Oz6jMOx.ERfJ0pTZcSr3fNHklGA6jaYyB.Bw.ri', 'System', 'Administrator', TRUE);

-- The administrator's first game (by level, 3 teams)
INSERT INTO games (user_id, name)
SELECT u.id, 'My game' FROM users u
WHERE u.username = 'admin' AND NOT EXISTS (SELECT 1 FROM games g WHERE g.user_id = u.id);

INSERT INTO game_teams (game_id, position, name, color)
SELECT g.id, t.position, t.name, t.color
FROM games g
JOIN users u ON u.id = g.user_id AND u.username = 'admin'
CROSS JOIN (
    SELECT 1 AS position, 'Yellow Team' AS name, 'amarillo' AS color
    UNION ALL SELECT 2, 'Red Team', 'rojo'
    UNION ALL SELECT 3, 'Blue Team', 'azul'
) t
WHERE NOT EXISTS (SELECT 1 FROM game_teams x WHERE x.game_id = g.id);
