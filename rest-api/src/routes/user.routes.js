const express = require('express');
const router = express.Router();
const { body, query, param } = require('express-validator');
const userController = require('../controllers/user.controller');
const validateRequest = require('../middlewares/validation.middleware');
const authMiddleware = require('../middlewares/auth.middleware');

// Все маршруты требуют аутентификации
router.use(authMiddleware);

// Получить свой профиль
router.get('/me', userController.getProfile);

// Обновить профиль
router.put('/me', [
  body('display_name').optional().trim(),
  body('avatar_url').optional().trim(),
  body('bio').optional().trim(),
  body('status').optional().trim()
], validateRequest, userController.updateProfile);

// Сменить пароль
router.post('/me/change-password', [
  body('currentPassword').notEmpty().withMessage('Текущий пароль обязателен'),
  body('newPassword').isLength({ min: 6 }).withMessage('Новый пароль должен быть не менее 6 символов')
], validateRequest, userController.changePassword);

// Обновить настройки
router.put('/me/settings', [
  body('settings').isObject().withMessage('Настройки должны быть объектом')
], validateRequest, userController.updateSettings);

// Поиск пользователей
router.get('/search', [
  query('query').notEmpty().withMessage('Поисковый запрос не может быть пустым'),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('offset').optional().isInt({ min: 0 })
], validateRequest, userController.searchUsers);

// Получить онлайн пользователей
router.get('/online', [
  query('limit').optional().isInt({ min: 1, max: 100 })
], validateRequest, userController.getOnlineUsers);

// Получить пользователя по ID
router.get('/:id', [
  param('id').isInt().withMessage('ID должен быть числом')
], validateRequest, userController.getUserById);

module.exports = router;