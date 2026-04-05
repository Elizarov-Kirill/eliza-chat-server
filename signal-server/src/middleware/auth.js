// signal-server/src/middleware/auth.js
const Token = require('../../../shared/models/Token');
const { User } = require('../../../shared/models');
const logger = require('../utils/logger');

// ✅ ВАЖНО: не создаем экземпляр Token до установки секрета
let tokenInstance = null;

async function authenticateWebSocket(ws, req) {
  try {
    logger.debug(`🔐 Аутентификация WebSocket подключения`);

    // ✅ Создаем экземпляр Token при первом использовании
    if (!tokenInstance) {
      tokenInstance = new Token();
      logger.debug('✅ Создан экземпляр Token');
    }

    const url = require('url').parse(req.url, true);
    const token = url.query.token;

    if (!token) {
      logger.warn('Токен не предоставлен');
      ws.close(1008, 'Token required');
      return { success: false, error: 'Token required' };
    }

    logger.debug(`Токен получен: ${token.substring(0, 30)}...`);
    logger.debug(`Длина токена: ${token.length}`);

    // Проверяем установлен ли секрет
    try {
      const secret = tokenInstance.getJwtSecret();
      logger.debug(`JWT секрет: ${secret ? '✓ установлен' : '✗ отсутствует'}`);
    } catch (e) {
      logger.error('❌ JWT секрет не установлен:', e.message);
      ws.close(1011, 'Server configuration error');
      return { success: false, error: 'Server configuration error' };
    }

    // Проверяем токен
    const decoded = tokenInstance.verifyAccessToken(token);

    if (!decoded) {
      logger.warn('❌ Токен невалиден');
      
      // Дополнительная диагностика
      try {
        const jwt = require('jsonwebtoken');
        const secret = tokenInstance.getJwtSecret();
        
        // Проверяем, может токен просто истек
        const expiredCheck = jwt.verify(token, secret, { ignoreExpiration: true });
        logger.debug('Токен (игнорируя expiration):', {
          ...expiredCheck,
          exp: new Date(expiredCheck.exp * 1000).toLocaleString()
        });
      } catch (e) {
        logger.error('Ошибка диагностики:', e.message);
      }
      
      return { success: false, error: 'Invalid token', code: 'INVALID_TOKEN' };
    }

    logger.info('✅ Токен валиден, пользователь:', {
      userId: decoded.userId,
      email: decoded.email,
      exp: new Date(decoded.exp * 1000).toLocaleString()
    });

    const userId = decoded.userId || decoded.id;
    const userEmail = decoded.email;
    const refreshTokenId = decoded.refreshTokenId;

    // Получаем пользователя из БД
    let userData = null;
    try {
      userData = await User.findById(userId);
      if (!userData) {
        logger.warn(`Пользователь ${userId} не найден в БД`);
        return { success: false, error: 'User not found', code: 'USER_NOT_FOUND' };
      }
    } catch (error) {
      logger.error(`Ошибка получения пользователя ${userId}:`, error.message);
      return { success: false, error: 'Database error', code: 'DB_ERROR' };
    }

    return {
      success: true,
      user: {
        id: userId,
        email: userEmail,
        username: userData.username || userEmail.split('@')[0],
        displayName: userData.display_name || userData.username || userEmail.split('@')[0]
      },
      token: token,
      refreshTokenId: refreshTokenId
    };

  } catch (error) {
    logger.error(`❌ Ошибка аутентификации: ${error.message}`);
    return { success: false, error: error.message, code: 'AUTH_ERROR' };
  }
}

module.exports = { authenticateWebSocket };
