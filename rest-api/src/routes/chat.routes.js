const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const chatController = require('../controllers/chat.controller');
const messageController = require('../controllers/message.controller');
const validateRequest = require('../middlewares/validation.middleware');
const authMiddleware = require('../middlewares/auth.middleware');

// Все маршруты требуют аутентификации
router.use(authMiddleware);

// 🔹 ЧАТЫ
// Создать чат
router.post('/', [
  body('type').optional().isIn(['private', 'group', 'channel']),
  body('name').optional().trim(),
  body('description').optional().trim(),
  body('userIds').optional().isArray()
], validateRequest, chatController.createChat);

// Получить мои чаты
router.get('/', chatController.getUserChats);

// Получить чат по ID
router.get('/:id', [
  param('id').isInt().withMessage('ID чата должен быть числом')
], validateRequest, chatController.getChatById);

// Обновить чат
router.put('/:id', [
  param('id').isInt().withMessage('ID чата должен быть числом'),
  body('name').optional().trim(),
  body('description').optional().trim()
], validateRequest, chatController.updateChat);

// Добавить участника
router.post('/:id/members', [
  param('id').isInt().withMessage('ID чата должен быть числом'),
  body('userId').isInt().withMessage('ID пользователя должен быть числом')
], validateRequest, chatController.addMember);

// Удалить участника
router.delete('/:id/members', [
  param('id').isInt().withMessage('ID чата должен быть числом'),
  body('userId').isInt().withMessage('ID пользователя должен быть числом')
], validateRequest, chatController.removeMember);

// 🔹 СООБЩЕНИЯ
// Отправить сообщение
router.post('/:chatId/messages', [
  param('chatId').isInt().withMessage('ID чата должен быть числом'),
  body('content').notEmpty().withMessage('Сообщение не может быть пустым'),
  body('type').optional().isIn(['text', 'image', 'file', 'system']),
  body('metadata').optional().isObject()
], validateRequest, messageController.sendMessage);

// Получить сообщения чата
router.get('/:chatId/messages', [
  param('chatId').isInt().withMessage('ID чата должен быть числом'),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('offset').optional().isInt({ min: 0 }),
  query('before').optional().isISO8601()
], validateRequest, messageController.getChatMessages);

// Пометить как прочитанные
router.post('/:chatId/messages/read', [
  param('chatId').isInt().withMessage('ID чата должен быть числом'),
  body('messageId').isInt().withMessage('ID сообщения должен быть числом')
], validateRequest, messageController.markAsRead);

// 🔹 ОТДЕЛЬНЫЕ СООБЩЕНИЯ
// Получить сообщение
router.get('/:chatId/messages/:messageId', [
  param('chatId').isInt().withMessage('ID чата должен быть числом'),
  param('messageId').isInt().withMessage('ID сообщения должен быть числом')
], validateRequest, messageController.getMessage);

// Редактировать сообщение
router.put('/:chatId/messages/:messageId', [
  param('chatId').isInt().withMessage('ID чата должен быть числом'),
  param('messageId').isInt().withMessage('ID сообщения должен быть числом'),
  body('content').notEmpty().withMessage('Сообщение не может быть пустым')
], validateRequest, messageController.editMessage);

// Удалить сообщение
router.delete('/:chatId/messages/:messageId', [
  param('chatId').isInt().withMessage('ID чата должен быть числом'),
  param('messageId').isInt().withMessage('ID сообщения должен быть числом')
], validateRequest, messageController.deleteMessage);

module.exports = router;