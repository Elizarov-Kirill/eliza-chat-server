const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const authController = require('../controllers/auth.controller');
const validateRequest = require('../middlewares/validation.middleware');

// Регистрация
router.post('/register', 
  [
    body('username').notEmpty().withMessage('Имя пользователя обязательно'),
    body('email').isEmail().withMessage('Некорректный email'),
    body('password').isLength({ min: 6 }).withMessage('Пароль должен быть не менее 6 символов'),
    body('display_name').optional().trim()
  ], 
  validateRequest, 
  authController.register
);

// Вход
router.post('/login',
  [
    body('email').notEmpty().withMessage('Введите email или имя пользователя'),
    body('password').notEmpty().withMessage('Пароль обязателен')
  ],
  validateRequest,
  authController.login
);

// Обновление токена
router.post('/refresh',
  [
    body('refreshToken').notEmpty().withMessage('Refresh токен обязателен')
  ],
  validateRequest,
  authController.refresh
);

// Выход
router.post('/logout',
  [
    body('refreshToken').notEmpty().withMessage('Refresh токен обязателен')
  ],
  validateRequest,
  authController.logout
);

module.exports = router;
