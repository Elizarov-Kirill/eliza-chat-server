const express = require('express');
const { body, param, query } = require('express-validator');
const { authenticate } = require('../middlewares/auth.middleware');
const { validate } = require('../middlewares/validation.middleware');
const messageController = require('../controllers/message.controller');

const router = express.Router();

// Все маршруты требуют аутентификации
router.use(authenticate);

// Отправить сообщение в чат
router.post('/:chatId',
  [
    param('chatId').isInt({ min: 1 }).withMessage('ID чата должен быть числом'),
    body('content').notEmpty().withMessage('Сообщение не может быть пустым'),
    body('type').optional().isIn(['text', 'image', 'file', 'audio', 'video']).withMessage('Недопустимый тип сообщения')
  ],
  validate,
  messageController.sendMessage
);

// Получить сообщения чата
router.get('/:chatId',
  [
    param('chatId').isInt({ min: 1 }).withMessage('ID чата должен быть числом'),
    query('limit').optional().isInt({ min: 1, max: 200 }).withMessage('Лимит должен быть от 1 до 200'),
    query('offset').optional().isInt({ min: 0 }).withMessage('Смещение должно быть неотрицательным числом')
  ],
  validate,
  messageController.getChatMessages
);

// Обновить сообщение
router.put('/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('ID сообщения должен быть числом'),
    body('content').notEmpty().withMessage('Сообщение не может быть пустым')
  ],
  validate,
  messageController.updateMessage
);

// Удалить сообщение
router.delete('/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('ID сообщения должен быть числом')
  ],
  validate,
  messageController.deleteMessage
);

// Отметить сообщение как прочитанное
router.post('/:id/read',
  [
    param('id').isInt({ min: 1 }).withMessage('ID сообщения должен быть числом')
  ],
  validate,
  messageController.markAsRead
);

module.exports = router;