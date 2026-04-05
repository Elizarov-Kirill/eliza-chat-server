const jwt = require('jsonwebtoken');
const config = require('../config');
const TokenClass = require('../../../shared/models/Token'); // Импортируем КЛАСС

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: 'Требуется аутентификация. Отсутствует токен.'
      });
    }

    const token = authHeader.split(' ')[1];
    
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Требуется аутентификация. Неверный формат токена.'
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, config.jwt.secret || process.env.JWT_SECRET || 'change_this_to_a_secure_secret_key_12345');
    } catch (err) {
      console.warn(`Неверный JWT токен: ${err.message}`);
      return res.status(401).json({
        success: false,
        error: 'Неверный или просроченный токен.'
      });
    }

    // СОЗДАЕМ ЭКЗЕМПЛЯР Token
    const tokenModel = new TokenClass();
    const tokenRecord = await tokenModel.findById(decoded.refreshTokenId || decoded.jti);
    
    if (!tokenRecord) {
      console.warn(`Refresh токен не найден в БД: ${decoded.refreshTokenId || decoded.jti}`);
      return res.status(401).json({
        success: false,
        error: 'Сессия не найдена. Пожалуйста, войдите снова.'
      });
    }

    if (!tokenRecord.is_active) {
      console.warn(`Refresh токен не активен: ${decoded.refreshTokenId || decoded.jti}`);
      return res.status(401).json({
        success: false,
        error: 'Сессия завершена. Пожалуйста, войдите снова.'
      });
    }

    req.user = {
      id: decoded.userId || decoded.id,
      username: decoded.username,
      email: decoded.email,
      refreshTokenId: decoded.refreshTokenId || decoded.jti
    };

    next();
  } catch (error) {
    console.error('Ошибка аутентификации:', error);
    return res.status(500).json({
      success: false,
      error: 'Внутренняя ошибка сервера при аутентификации.'
    });
  }
};

module.exports = authenticate;