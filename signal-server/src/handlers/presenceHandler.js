const { User } = require('../../../shared/models');
const ConnectionManager = require('../services/ConnectionManager');
const logger = require('../utils/logger');

class PresenceHandler {
  constructor() {
    this.connectionManager = ConnectionManager;
  }

  async handleUserOnline(userId, connection) {
    try {
      // Обновляем статус пользователя в БД
      await User.updateOnlineStatus(userId, true);
      await User.updateLastSeen(userId);

      logger.info(`🌐 Пользователь ${connection.user.email} теперь онлайн`);

      // Рассылаем статус онлайн (пока просто логируем)
      // TODO: Добавить рассылку друзьям/контактам

    } catch (error) {
      logger.error(`❌ Ошибка обработки онлайн-статуса: ${error.message}`);
    }
  }

  async handleUserOffline(userId) {
    try {
      // Обновляем статус пользователя в БД
      await User.updateOnlineStatus(userId, false);

      logger.info(`🌑 Пользователь ID ${userId} теперь оффлайн`);

      // Рассылаем статус оффлайн (пока просто логируем)
      // TODO: Добавить рассылку друзьям/контактам

    } catch (error) {
      logger.error(`❌ Ошибка обработки оффлайн-статуса: ${error.message}`);
    }
  }
}

module.exports = new PresenceHandler();