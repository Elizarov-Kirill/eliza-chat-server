// shared/models/Token.js
const BaseModel = require('./base/BaseModel');
const { v4: uuidv4 } = require('uuid');
const jwt = require('jsonwebtoken');

/**
 * Модель для работы с JWT токенами и refresh токенами
 * Управляет сессиями пользователей, генерацией и верификацией токенов
 */

// ✅ Храним секрет как статическое свойство класса
let _jwtSecret = null;

class Token extends BaseModel {
  constructor() {
    super('refresh_tokens'); // Используем существующую таблицу
    
    // Для обратной совместимости - если статический секрет установлен,
    // сохраняем его в экземпляре (некоторый код может ожидать this.jwtSecret)
    if (_jwtSecret) {
      this.jwtSecret = _jwtSecret;
    }
  }

  /**
   * ✅ Статический метод для установки JWT секрета
   * @param {string} secret - JWT секрет
   */
  static setJwtSecret(secret) {
    if (!secret) {
      console.error('❌ Ошибка: передан пустой JWT секрет');
      return;
    }
    _jwtSecret = secret;
    console.log(`✅ JWT секрет установлен статически (${secret.length} символов)`);
  }

  /**
   * ✅ Статический метод для получения JWT секрета
   * @returns {string} JWT секрет
   */
  static getJwtSecret() {
    if (_jwtSecret) {
      return _jwtSecret;
    }
    
    // Fallback на process.env для обратной совместимости
    const envSecret = process.env.JWT_SECRET;
    if (envSecret) {
      console.log('⚠️ JWT_SECRET получен из process.env (статически не установлен)');
      _jwtSecret = envSecret; // Кэшируем
      return envSecret;
    }
    
    throw new Error('JWT_SECRET не установлен ни статически, ни в process.env');
  }

  /**
   * ✅ Проверяет, установлен ли JWT секрет
   * @returns {boolean}
   */
  static isJwtSecretSet() {
    return _jwtSecret !== null || !!process.env.JWT_SECRET;
  }

  /**
   * ✅ Метод экземпляра для получения JWT секрета
   * @returns {string} JWT секрет
   */
  getJwtSecret() {
    // Сначала пробуем статический секрет
    if (_jwtSecret) {
      return _jwtSecret;
    }
    
    // Затем пробуем this.jwtSecret (для обратной совместимости)
    if (this.jwtSecret) {
      return this.jwtSecret;
    }
    
    // Затем пробуем process.env
    const envSecret = process.env.JWT_SECRET;
    if (envSecret) {
      console.log('⚠️ Использую JWT_SECRET из process.env (не установлен в экземпляре)');
      this.jwtSecret = envSecret; // Кэшируем в экземпляре
      _jwtSecret = envSecret; // Кэшируем статически
      return envSecret;
    }
    
    // Критическая ошибка
    console.error('❌ КРИТИЧЕСКАЯ ОШИБКА: JWT_SECRET не установлен!');
    console.error('   Установите через Token.setJwtSecret() или в .env файле');
    throw new Error('JWT_SECRET is not set');
  }

  /**
   * Создает новый refresh токен для пользователя
   * @param {number} userId - ID пользователя
   * @param {Object} deviceInfo - Информация об устройстве
   * @param {string} ipAddress - IP адрес клиента
   * @returns {Object} { refreshToken, tokenRecord }
   */
  async createRefreshToken(userId, deviceInfo = {}, ipAddress = null) {
    // Генерируем случайный токен
    const refreshToken = uuidv4();

    // Время жизни refresh токена (30 дней)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    const tokenData = {
      id: uuidv4(), // Генерируем UUID для id
      user_id: userId,
      token: refreshToken, // Сохраняем сам токен
      device_info: JSON.stringify(deviceInfo),
      ip_address: ipAddress,
      expires_at: expiresAt,
      created_at: new Date(),
      is_active: true,
      last_used_at: new Date()
    };

    try {
      const tokenRecord = await this.create(tokenData);

      // Удаляем старые неактивные токены пользователя
      await this.cleanupInactiveTokens(userId);

      return {
        refreshToken,
        tokenRecord: this.serializeToken(tokenRecord)
      };
    } catch (error) {
      console.error('Ошибка создания refresh токена:', error);
      throw new Error('Не удалось создать токен');
    }
  }

  /**
   * Проверяет валидность refresh токена
   * @param {string} token - Refresh токен
   * @returns {Object} Информация о токене и пользователе или null
   */
  async verifyRefreshToken(token) {
    try {
      const query = `
        SELECT rt.*, u.id as user_id, u.username, u.email, u.display_name
        FROM refresh_tokens rt
        JOIN users u ON rt.user_id = u.id
        WHERE rt.token = $1
          AND rt.is_active = true
          AND rt.expires_at > CURRENT_TIMESTAMP
      `;

      const result = await this.db.query(query, [token]);

      if (result.rows.length === 0) {
        return null;
      }

      const tokenRecord = result.rows[0];

      // Обновляем время последнего использования
      await this.updateLastUsed(tokenRecord.id);

      return {
        token: this.serializeToken(tokenRecord),
        user: {
          id: tokenRecord.user_id,
          username: tokenRecord.username,
          email: tokenRecord.email,
          display_name: tokenRecord.display_name
        }
      };
    } catch (error) {
      console.error('Ошибка верификации токена:', error);
      return null;
    }
  }

  /**
   * Отзывает (деактивирует) токен
   * @param {string} token - Токен для отзыва
   * @param {string} reason - Причина отзыва
   * @returns {boolean} Успешность операции
   */
  async revokeToken(token, reason = 'manual_revocation') {
    try {
      const query = `
        UPDATE refresh_tokens
        SET is_active = false, revoked_reason = $2, last_used_at = CURRENT_TIMESTAMP
        WHERE token = $1 AND is_active = true
        RETURNING *
      `;

      const result = await this.db.query(query, [token, reason]);
      return result.rows.length > 0;
    } catch (error) {
      console.error('Ошибка отзыва токена:', error);
      return false;
    }
  }

  /**
   * Отзывает все активные токены пользователя
   * @param {number} userId - ID пользователя
   * @param {string} reason - Причина отзыва
   * @returns {number} Количество отозванных токенов
   */
  async revokeAllUserTokens(userId, reason = 'logout_all') {
    try {
      const query = `
        UPDATE refresh_tokens
        SET is_active = false, revoked_reason = $2, last_used_at = CURRENT_TIMESTAMP
        WHERE user_id = $1 AND is_active = true
        RETURNING id
      `;

      const result = await this.db.query(query, [userId, reason]);
      return result.rows.length;
    } catch (error) {
      console.error('Ошибка отзыва всех токенов:', error);
      return 0;
    }
  }

  /**
   * Получает активные сессии пользователя
   * @param {number} userId - ID пользователя
   * @returns {Array} Массив активных сессий
   */
  async getUserSessions(userId) {
    try {
      const query = `
        SELECT
          id,
          device_info,
          ip_address,
          created_at,
          expires_at,
          last_used_at,
          is_active,
          revoked_reason
        FROM refresh_tokens
        WHERE user_id = $1
          AND expires_at > CURRENT_TIMESTAMP
        ORDER BY created_at DESC
      `;

      const result = await this.db.query(query, [userId]);

      return result.rows.map(row => ({
        id: row.id,
        device_info: row.device_info ? JSON.parse(row.device_info) : {},
        ip_address: row.ip_address,
        created_at: row.created_at,
        expires_at: row.expires_at,
        last_used_at: row.last_used_at,
        is_active: row.is_active,
        revoked_reason: row.revoked_reason,
        is_current: false // Можно определить по текущему токену
      }));
    } catch (error) {
      console.error('Ошибка получения сессий:', error);
      return [];
    }
  }

  /**
   * Генерирует JWT access token
   * @param {Object} user - Объект пользователя
   * @param {string} refreshTokenId - ID refresh токена (для инвалидации)
   * @returns {string} JWT токен
   */
  generateAccessToken(user, refreshTokenId = null) {
    const payload = {
      userId: user.id,
      username: user.username,
      email: user.email,
      refreshTokenId: refreshTokenId,
      type: 'access'
    };

    const secret = this.getJwtSecret();
    const expiresIn = process.env.JWT_ACCESS_EXPIRES_IN || '15m';

    return jwt.sign(payload, secret, { expiresIn });
  }

  /**
   * Проверяет JWT access token
   * @param {string} token - JWT токен
   * @returns {Object|null} Декодированные данные или null
   */
  verifyAccessToken(token) {
    try {
      const secret = this.getJwtSecret();
      
      // Для диагностики (можно убрать в продакшене)
      console.log(`🔍 verifyAccessToken: проверка токена (${token.substring(0, 20)}...)`);
      
      const decoded = jwt.verify(token, secret);
      
      console.log('✅ verifyAccessToken: успешно', {
        userId: decoded.userId,
        email: decoded.email,
        exp: new Date(decoded.exp * 1000).toLocaleString()
      });
      
      return decoded;
    } catch (error) {
      console.error('❌ verifyAccessToken: ошибка', error.message);
      if (error.name === 'TokenExpiredError') {
        console.error('   Токен истек:', new Date(error.expiredAt).toLocaleString());
      }
      if (error.name === 'JsonWebTokenError') {
        console.error('   Ошибка JWT:', error.message);
      }
      return null;
    }
  }

  /**
   * Удаляет неактивные и просроченные токены пользователя
   * @param {number} userId - ID пользователя
   * @returns {number} Количество удаленных токенов
   */
  async cleanupInactiveTokens(userId) {
    try {
      const query = `
        DELETE FROM refresh_tokens
        WHERE user_id = $1
          AND (is_active = false OR expires_at <= CURRENT_TIMESTAMP)
      `;

      const result = await this.db.query(query, [userId]);
      return result.rowCount || 0;
    } catch (error) {
      console.error('Ошибка очистки токенов:', error);
      return 0;
    }
  }

  /**
   * Обновляет время последнего использования токена
   * @param {string} tokenId - UUID токена
   */
  async updateLastUsed(tokenId) {
    try {
      await this.db.query(
        'UPDATE refresh_tokens SET last_used_at = CURRENT_TIMESTAMP WHERE id = $1',
        [tokenId]
      );
    } catch (error) {
      console.error('Ошибка обновления времени использования:', error);
    }
  }

  /**
   * Сериализует запись токена для безопасного возврата клиенту
   * @param {Object} tokenRecord - Запись из БД
   * @returns {Object} Сериализованный токен
   */
  serializeToken(tokenRecord) {
    return {
      id: tokenRecord.id,
      user_id: tokenRecord.user_id,
      device_info: tokenRecord.device_info ? JSON.parse(tokenRecord.device_info) : {},
      ip_address: tokenRecord.ip_address,
      expires_at: tokenRecord.expires_at,
      created_at: tokenRecord.created_at,
      is_active: tokenRecord.is_active,
      last_used_at: tokenRecord.last_used_at,
      revoked_reason: tokenRecord.revoked_reason
    };
  }

  /**
   * Проверяет, активен ли токен
   * @param {string} token - Refresh токен
   * @returns {boolean}
   */
  async isTokenActive(token) {
    try {
      const query = `
        SELECT COUNT(*) as count
        FROM refresh_tokens
        WHERE token = $1
          AND is_active = true
          AND expires_at > CURRENT_TIMESTAMP
      `;

      const result = await this.db.query(query, [token]);
      return parseInt(result.rows[0].count) > 0;
    } catch (error) {
      console.error('Ошибка проверки активности токена:', error);
      return false;
    }
  }

  /**
   * Получает токен по его ID
   * @param {string} tokenId - UUID токена
   * @returns {Object|null} Запись токена
   */
  async findById(tokenId) {
    try {
      const result = await this.db.query(
        'SELECT * FROM refresh_tokens WHERE id = $1',
        [tokenId]
      );
      return result.rows.length > 0 ? this.serializeToken(result.rows[0]) : null;
    } catch (error) {
      console.error('Ошибка поиска токена по ID:', error);
      return null;
    }
  }

  /**
   * Получает все активные токены пользователя
   * @param {number} userId - ID пользователя
   * @returns {Array} Массив активных токенов
   */
  async getUserTokens(userId) {
    try {
      const result = await this.db.query(
        'SELECT * FROM refresh_tokens WHERE user_id = $1 AND is_active = true',
        [userId]
      );
      return result.rows.map(row => this.serializeToken(row));
    } catch (error) {
      console.error('Ошибка получения токенов пользователя:', error);
      return [];
    }
  }

  /**
   * ✅ Статический метод для проверки установлен ли JWT секрет
   * @returns {boolean}
   */
  static isJwtSecretSet() {
    return _jwtSecret !== null || !!process.env.JWT_SECRET;
  }
}

// ✅ Экспортируем класс
module.exports = Token;
