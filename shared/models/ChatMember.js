// shared/models/ChatMember.js
const BaseModel = require('./base/BaseModel');

/**
 * Модель для работы с участниками чатов
 * Управляет добавлением, удалением и ролями участников в чатах
 */
class ChatMember extends BaseModel {
  constructor() {
    super('chat_members'); // Используем существующую таблицу
  }

  /**
   * Добавляет участника в чат
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @param {string} role - Роль участника: 'member', 'admin', 'owner'
   * @returns {Object} Добавленный участник
   */
  async addMember(chatId, userId, role = 'member') {
    // Валидация роли
    const validRoles = ['member', 'admin', 'owner'];
    if (!validRoles.includes(role)) {
      throw new Error(`Недопустимая роль. Допустимые значения: ${validRoles.join(', ')}`);
    }

    const now = new Date();

    try {
      const memberData = {
        chat_id: chatId,
        user_id: userId,
        role: role,
        joined_at: now,
        unread_count: 0
      };

      const result = await this.create(memberData);
      return this.serializeMember(result);
    } catch (error) {
      // Проверяем, не является ли пользователь уже участником
      if (error.code === '23505') { // unique_violation (предполагаем уникальный индекс на chat_id + user_id)
        const existingMember = await this.getMember(chatId, userId);
        return existingMember;
      }
      
      console.error('Ошибка добавления участника:', error);
      throw new Error(`Не удалось добавить участника: ${error.message}`);
    }
  }

  /**
   * Удаляет участника из чата
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя для удаления
   * @param {number} removerId - ID пользователя, который удаляет
   * @returns {boolean} Успешность операции
   */
  async removeMember(chatId, userId, removerId = null) {
    try {
      // Проверяем права на удаление (если указан removerId)
      if (removerId && removerId !== userId) {
        const canRemove = await this.canRemoveMember(chatId, userId, removerId);
        if (!canRemove) {
          throw new Error('Недостаточно прав для удаления участника');
        }
      }

      const result = await this.db.query(
        'DELETE FROM chat_members WHERE chat_id = $1 AND user_id = $2 RETURNING id',
        [chatId, userId]
      );

      return result.rows.length > 0;
    } catch (error) {
      console.error('Ошибка удаления участника:', error);
      throw error;
    }
  }

  /**
   * Обновляет роль участника в чате
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @param {string} newRole - Новая роль
   * @param {number} updaterId - ID пользователя, который обновляет роль
   * @returns {Object} Обновленный участник
   */
  async updateRole(chatId, userId, newRole, updaterId) {
    // Проверяем права на обновление роли
    const canUpdateRole = await this.canUpdateRole(chatId, userId, newRole, updaterId);
    if (!canUpdateRole) {
      throw new Error('Недостаточно прав для обновления роли');
    }

    // Валидация роли
    const validRoles = ['member', 'admin', 'owner'];
    if (!validRoles.includes(newRole)) {
      throw new Error(`Недопустимая роль. Допустимые значения: ${validRoles.join(', ')}`);
    }

    try {
      const result = await this.db.query(
        `UPDATE chat_members 
         SET role = $3
         WHERE chat_id = $1 AND user_id = $2
         RETURNING *`,
        [chatId, userId, newRole]
      );

      if (result.rows.length === 0) {
        throw new Error('Участник не найден');
      }

      return this.serializeMember(result.rows[0]);
    } catch (error) {
      console.error('Ошибка обновления роли:', error);
      throw error;
    }
  }

  /**
   * Проверяет, является ли пользователь участником чата
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {boolean}
   */
  async isMember(chatId, userId) {
    try {
      const result = await this.db.query(
        'SELECT COUNT(*) as count FROM chat_members WHERE chat_id = $1 AND user_id = $2',
        [chatId, userId]
      );
      return parseInt(result.rows[0].count) > 0;
    } catch (error) {
      console.error('Ошибка проверки участника:', error);
      return false;
    }
  }

  /**
   * Проверяет, является ли пользователь администратором чата
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {boolean}
   */
  async isAdmin(chatId, userId) {
    try {
      const result = await this.db.query(
        'SELECT role FROM chat_members WHERE chat_id = $1 AND user_id = $2',
        [chatId, userId]
      );

      if (result.rows.length === 0) {
        return false;
      }

      const role = result.rows[0].role;
      return role === 'admin' || role === 'owner';
    } catch (error) {
      console.error('Ошибка проверки администратора:', error);
      return false;
    }
  }

  /**
   * Проверяет, является ли пользователь владельцем чата
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {boolean}
   */
  async isOwner(chatId, userId) {
    try {
      const result = await this.db.query(
        'SELECT role FROM chat_members WHERE chat_id = $1 AND user_id = $2',
        [chatId, userId]
      );

      if (result.rows.length === 0) {
        return false;
      }

      return result.rows[0].role === 'owner';
    } catch (error) {
      console.error('Ошибка проверки владельца:', error);
      return false;
    }
  }

  /**
   * Обновляет ID последнего прочитанного сообщения
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @param {number} messageId - ID сообщения
   * @returns {boolean} Успешность операции
   */
  async updateLastRead(chatId, userId, messageId) {
    try {
      // Этот метод будет обновлен после создания модели MessageRead
      // Пока просто возвращаем true
      return true;
    } catch (error) {
      console.error('Ошибка обновления последнего прочитанного:', error);
      return false;
    }
  }

  /**
   * Включает/отключает уведомления для участника чата
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @param {boolean} muted - true для отключения уведомлений
   * @returns {boolean} Успешность операции
   */
  async muteChat(chatId, userId, muted = true) {
    try {
      // В текущей структуре таблицы нет поля для muted
      // Можно добавить поле settings JSONB или muted boolean
      // Пока просто возвращаем успех
      return true;
    } catch (error) {
      console.error('Ошибка отключения уведомлений:', error);
      return false;
    }
  }

  /**
   * Получает всех участников чата
   * @param {number} chatId - ID чата
   * @returns {Array} Массив участников чата
   */
  async getChatMembers(chatId) {
    try {
      const query = `
        SELECT cm.*, u.username, u.display_name, u.avatar_url, u.is_online, u.status
        FROM chat_members cm
        JOIN users u ON cm.user_id = u.id
        WHERE cm.chat_id = $1
        ORDER BY 
          CASE cm.role 
            WHEN 'owner' THEN 1
            WHEN 'admin' THEN 2
            ELSE 3
          END,
          cm.joined_at ASC
      `;

      const result = await this.db.query(query, [chatId]);
      
      return result.rows.map(row => this.serializeMemberWithUser(row));
    } catch (error) {
      console.error('Ошибка получения участников чата:', error);
      return [];
    }
  }

  /**
   * Получает информацию об участнике чата
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {Object} Информация об участнике или null
   */
  async getMember(chatId, userId) {
    try {
      const query = `
        SELECT cm.*, u.username, u.display_name, u.avatar_url
        FROM chat_members cm
        JOIN users u ON cm.user_id = u.id
        WHERE cm.chat_id = $1 AND cm.user_id = $2
      `;

      const result = await this.db.query(query, [chatId, userId]);
      
      if (result.rows.length === 0) {
        return null;
      }

      return this.serializeMemberWithUser(result.rows[0]);
    } catch (error) {
      console.error('Ошибка получения участника:', error);
      return null;
    }
  }

  /**
   * Получает количество участников чата
   * @param {number} chatId - ID чата
   * @returns {number} Количество участников
   */
  async getMemberCount(chatId) {
    try {
      const result = await this.db.query(
        'SELECT COUNT(*) as count FROM chat_members WHERE chat_id = $1',
        [chatId]
      );
      return parseInt(result.rows[0].count);
    } catch (error) {
      console.error('Ошибка получения количества участников:', error);
      return 0;
    }
  }

  /**
   * Получает все чаты, в которых состоит пользователь
   * @param {number} userId - ID пользователя
   * @returns {Array} Массив ID чатов
   */
  async getUserChatIds(userId) {
    try {
      const result = await this.db.query(
        'SELECT chat_id FROM chat_members WHERE user_id = $1',
        [userId]
      );
      return result.rows.map(row => row.chat_id);
    } catch (error) {
      console.error('Ошибка получения ID чатов пользователя:', error);
      return [];
    }
  }

  /**
   * Обновляет счетчик непрочитанных сообщений
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @param {number} increment - На сколько увеличить счетчик
   * @returns {boolean} Успешность операции
   */
  async updateUnreadCount(chatId, userId, increment = 1) {
    try {
      const result = await this.db.query(
        `UPDATE chat_members 
         SET unread_count = unread_count + $3
         WHERE chat_id = $1 AND user_id = $2
         RETURNING unread_count`,
        [chatId, userId, increment]
      );

      return result.rows.length > 0;
    } catch (error) {
      console.error('Ошибка обновления счетчика непрочитанных:', error);
      return false;
    }
  }

  /**
   * Сбрасывает счетчик непрочитанных сообщений
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {boolean} Успешность операции
   */
  async resetUnreadCount(chatId, userId) {
    try {
      const result = await this.db.query(
        `UPDATE chat_members 
         SET unread_count = 0
         WHERE chat_id = $1 AND user_id = $2
         RETURNING unread_count`,
        [chatId, userId]
      );

      return result.rows.length > 0;
    } catch (error) {
      console.error('Ошибка сброса счетчика непрочитанных:', error);
      return false;
    }
  }

  /**
   * Проверяет, может ли пользователь удалить другого участника
   * @param {number} chatId - ID чата
   * @param {number} targetUserId - ID удаляемого пользователя
   * @param {number} removerId - ID пользователя, который удаляет
   * @returns {boolean}
   */
  async canRemoveMember(chatId, targetUserId, removerId) {
    // Пользователь не может удалить сам себя (используйте removeMember с одним userId для выхода)
    if (targetUserId === removerId) {
      return false;
    }

    // Проверяем роль удаляющего
    const removerRole = await this.getMemberRole(chatId, removerId);
    const targetRole = await this.getMemberRole(chatId, targetUserId);

    if (!removerRole || !targetRole) {
      return false;
    }

    // Владелец может удалить кого угодно
    if (removerRole === 'owner') {
      return true;
    }

    // Админ может удалить только обычных участников
    if (removerRole === 'admin' && targetRole === 'member') {
      return true;
    }

    return false;
  }

  /**
   * Проверяет, может ли пользователь обновить роль другого участника
   * @param {number} chatId - ID чата
   * @param {number} targetUserId - ID пользователя, чью роль обновляют
   * @param {string} newRole - Новая роль
   * @param {number} updaterId - ID пользователя, который обновляет роль
   * @returns {boolean}
   */
  async canUpdateRole(chatId, targetUserId, newRole, updaterId) {
    // Пользователь не может изменить свою роль
    if (targetUserId === updaterId) {
      return false;
    }

    const updaterRole = await this.getMemberRole(chatId, updaterId);
    const targetRole = await this.getMemberRole(chatId, targetUserId);

    if (!updaterRole || !targetRole) {
      return false;
    }

    // Только владелец может назначать роли
    if (updaterRole !== 'owner') {
      return false;
    }

    // Владелец не может изменить свою роль
    if (targetRole === 'owner') {
      return false;
    }

    // Владелец не может назначить другого владельца (только передача владения)
    if (newRole === 'owner') {
      // Это должна быть отдельная операция передачи владения
      return false;
    }

    return true;
  }

  /**
   * Получает роль участника в чате
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {string|null} Роль или null если не участник
   */
  async getMemberRole(chatId, userId) {
    try {
      const result = await this.db.query(
        'SELECT role FROM chat_members WHERE chat_id = $1 AND user_id = $2',
        [chatId, userId]
      );

      return result.rows.length > 0 ? result.rows[0].role : null;
    } catch (error) {
      console.error('Ошибка получения роли участника:', error);
      return null;
    }
  }

  /**
   * Сериализует объект участника чата
   * @param {Object} member - Объект участника из БД
   * @returns {Object} Сериализованный участник
   */
  serializeMember(member) {
    return {
      id: member.id,
      chat_id: member.chat_id,
      user_id: member.user_id,
      role: member.role,
      joined_at: member.joined_at,
      unread_count: member.unread_count || 0
    };
  }

  /**
   * Сериализует объект участника с информацией о пользователе
   * @param {Object} row - Строка из БД с join users
   * @returns {Object} Сериализованный участник с данными пользователя
   */
  serializeMemberWithUser(row) {
    return {
      id: row.id,
      chat_id: row.chat_id,
      user_id: row.user_id,
      role: row.role,
      joined_at: row.joined_at,
      unread_count: row.unread_count || 0,
      user: {
        id: row.user_id,
        username: row.username,
        display_name: row.display_name,
        avatar_url: row.avatar_url,
        is_online: row.is_online,
        status: row.status
      }
    };
  }
}

module.exports = new ChatMember();