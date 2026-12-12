// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Subida y borrado de imágenes de las preguntas
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');

const IMAGES_DIR = path.join(__dirname, '..', 'assets', 'img');

// Solo se aceptan imágenes en formatos seguros (no SVG, que puede contener scripts)
const allowedImageTypes = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
};

const multerUpload = multer({
    storage: multer.diskStorage({
        destination: IMAGES_DIR,
        filename: (req, file, cb) => {
            const extension = path.extname(file.originalname).toLowerCase();
            cb(null, Date.now() + '-' + crypto.randomBytes(4).toString('hex') + extension);
        },
    }),
    limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
    fileFilter: (req, file, cb) => {
        const extension = path.extname(file.originalname).toLowerCase();
        if (allowedImageTypes[extension] && allowedImageTypes[extension] === file.mimetype) {
            return cb(null, true);
        }
        cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
    },
});

// Envuelve la subida para responder con un mensaje claro si el archivo no es válido
const uploadImage = (fieldName) => (req, res, next) => {
    multerUpload.single(fieldName)(req, res, (err) => {
        if (!err) return next();
        const message = err.code === 'LIMIT_FILE_SIZE'
            ? 'La imagen no puede superar los 5 MB.'
            : 'Solo se permiten imágenes JPG, PNG, GIF o WEBP.';
        return res.status(400).json({ success: false, message });
    });
};

// Para formularios multipart sin archivos (gestión de usuarios)
const parseFormWithoutFiles = multer().none();

// Archivo de un juego para importar: se lee en memoria y se valida después
const MAX_GAME_FILE_BYTES = 60 * 1024 * 1024; // 60 MB: admite varias imágenes de hasta 5 MB
const gameFileUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_GAME_FILE_BYTES, files: 1 } });
const uploadGameFile = (fieldName) => (req, res, next) => {
    gameFileUpload.single(fieldName)(req, res, (err) => {
        if (!err) return next();
        const message = err.code === 'LIMIT_FILE_SIZE'
            ? 'El archivo no puede superar los 60 MB.'
            : 'No se pudo leer el archivo.';
        return res.status(400).json({ success: false, message });
    });
};

// Borra una imagen del disco sin interrumpir la petición si falla
function deleteImageFile(filename) {
    if (!filename) return;
    fs.promises.unlink(path.join(IMAGES_DIR, path.basename(filename))).catch(err => {
        if (err.code !== 'ENOENT') {
            console.error(`Error al eliminar la imagen ${filename}:`, err);
        }
    });
}

module.exports = { IMAGES_DIR, uploadImage, uploadGameFile, parseFormWithoutFiles, deleteImageFile };
