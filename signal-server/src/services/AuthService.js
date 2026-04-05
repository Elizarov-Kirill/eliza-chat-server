const jwt = require('jsonwebtoken');
const User = require('../../../shared/models/User');
const Token = require('../../../shared/models/Token');
const logger = require('../utils/logger');

class AuthService {
  constructor() {
    this.jwtSecret = process.env.JWT_SECRET || 'eliza_chat_dev_secret_key';
  }
  
  async authenticate(token) {
    try {
      // Проверяем JWT токен
      const decoded = jwt.verify(token, this.jwtSecret);
      
      if (!decoded || !decoded.userId || !decoded.refreshTokenId) {
        logger.warn(`Невалидный JWT токен: ${token ? token.substring(0, 20) + '...' : 'пустой'}`);
        return null;
      }
      
      // Проверяем refresh токен в БД
      const refreshToken = await Token.findById(decoded.refreshTokenId);
      if (!refreshToken || !refreshToken.is_active) {
        logger.warn(`Refresh токен неактивен: ${decoded.refreshTokenId}`);
        return null;
      }
      
      // Проверяем срок действия refresh токена
      const expiresAt = new Date(refreshToken.expires_at);
      if (expiresAt < new Date()) {
        logger.warn(`Refresh токен истек: ${decoded.refreshTokenId}`);
        return null;
      }
      
      // Получаем пользователя
      const user = await User.findById(decoded.userId);
      if (!user) {
        logger.warn(`Пользователь не найден: ${decoded.userId}`);
        return null;
      }
      
      logger.info(`Аутентификация успешна: ${user.username} (${user.id})`);
      return {
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          display_name: user.display_name,
          avatar_url: user.avatar_url,
          status: user.status
        },
        refreshTokenId: decoded.refreshTokenId,
        sessionId: decoded.sessionId || null
      };
    } catch (error) {
      logger.error(`Ошибка аутентификации: ${error.message}`);
      return null;
    }
  }
  
  async updateUserPresence(userId, isOnline) {
    try {
      await User.update(userId, { 
        is_online: isOnline,
        last_seen: new Date()
      });
      
      logger.debug(`Статус пользователя ${userId} обновлен: ${isOnline ? 'online' : 'offline'}`);
      return true;
    } catch (error) {
      logger.error(`Ошибка обновления статуса пользователя ${userId}: ${error.message}`);
      return false;
    }
  }
  
  async revokeSession(refreshTokenId) {
    try {
      // Ищем токен по ID и деактивируем его
      const token = await Token.findById(refreshTokenId);
      if (token) {
        await pool.query(
          'UPDATE refresh_tokens SET is_active = false, revoked_reason = $2 WHERE id = $1',
          [refreshTokenId, 'ws_logout']
        );
        logger.info(`Сессия отозвана: ${refreshTokenId}`);
      }
      return true;
    } catch (error) {
      logger.error(`Ошибка отзыва сессии: ${error.message}`);
      return false;
    }
  }
}

module.exports = new AuthService();