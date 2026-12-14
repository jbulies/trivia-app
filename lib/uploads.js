// SPDX-FileCopyrightText: 2026 jbulies
// SPDX-License-Identifier: AGPL-3.0-or-later

// Uploading and deleting question images
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');

const IMAGES_DIR = path.join(__dirname, '..', 'assets', 'img');

// Only safe image formats are accepted (no SVG, which can contain scripts)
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

// Wraps the upload to answer with a clear message when the file is not valid
const uploadImage = (fieldName) => (req, res, next) => {
    multerUpload.single(fieldName)(req, res, (err) => {
        if (!err) return next();
        const message = err.code === 'LIMIT_FILE_SIZE'
            ? req.t('errors.imageTooLarge')
            : req.t('errors.imageType');
        return res.status(400).json({ success: false, message });
    });
};

// For multipart forms without files (user management)
const parseFormWithoutFiles = multer().none();

// Game file to import: read into memory and validated afterwards
const MAX_GAME_FILE_BYTES = 60 * 1024 * 1024; // 60 MB: room for several images of up to 5 MB
const gameFileUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_GAME_FILE_BYTES, files: 1 } });
const uploadGameFile = (fieldName) => (req, res, next) => {
    gameFileUpload.single(fieldName)(req, res, (err) => {
        if (!err) return next();
        const message = err.code === 'LIMIT_FILE_SIZE'
            ? req.t('errors.fileTooLarge')
            : req.t('errors.fileUnreadable');
        return res.status(400).json({ success: false, message });
    });
};

// Deletes an image from disk without interrupting the request if it fails
function deleteImageFile(filename) {
    if (!filename) return;
    fs.promises.unlink(path.join(IMAGES_DIR, path.basename(filename))).catch(err => {
        if (err.code !== 'ENOENT') {
            console.error(`Could not delete the image ${filename}:`, err);
        }
    });
}

module.exports = { IMAGES_DIR, uploadImage, uploadGameFile, parseFormWithoutFiles, deleteImageFile };
