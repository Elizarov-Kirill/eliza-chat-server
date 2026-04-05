const express = require('express');
const router = express.Router();

// Health check
router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Eliza Chat API is running',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Подключаем маршруты
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./user.routes'));
router.use('/chats', require('./chat.routes'));

module.exports = router;