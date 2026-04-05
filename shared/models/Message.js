// shared/models/Message.js - ИСПРАВЛЕННЫЙ
const BaseModel = require('./base/BaseModel');
const Chat = require('./Chat');
const ChatMember = require('./ChatMember');

/**
 * Модель для работы с сообщениями
 * Управляет отправкой, получением, редактированием и удалением сообщений
 */
class Message extends BaseModel {
  constructor() {
    super('messages'); // Используем существующую таблицу
  }

  /**
   * Отправляет новое сообщение в чат
   * @param {number} chatId - ID чата
   * @param {number} senderId - ID отправителя
   * @param {string} content - Текст сообщения
   * @param {string} messageType - Тип сообщения: 'text', 'image', 'file', 'system'
   * @param {number} replyToId - ID сообщения, на которое отвечаем
   * @param {Object} metadata - Дополнительные метаданные
   * @returns {Object} Отправленное сообщение
   */
  // Временно замените метод sendMessage в Message.js на упрощенную версию:

  async sendMessage(chatId, senderId, content, messageType = 'text', replyToId = null, metadata = {}) {
    console.log(`🔍 sendMessage called: chat=${chatId}, sender=${senderId}`);

    // Быстрая валидация
    if (!chatId || !senderId || !content) {
      throw new Error('Неверные параметры для отправки сообщения');
    }

    try {
      // 1. Быстрая проверка участника (без транзакции)
      const isMember = await ChatMember.isMember(chatId, senderId);
      if (!isMember) {
        throw new Error('Отправитель не является участником чата');
      }

      // 2. Проверяем чат
      const chat = await Chat.findById(chatId);
      if (!chat) {
        throw new Error('Чат не найден');
      }

      // 3. Проверяем replyTo
      if (replyToId) {
        const repliedMessage = await this.findById(replyToId);
        if (!repliedMessage || repliedMessage.chat_id !== chatId) {
          throw new Error('Сообщение для ответа не найдено или принадлежит другому чату');
        }
      }

      const now = new Date();

      // 4. СОЗДАЕМ СООБЩЕНИЕ БЕЗ ТРАНЗАКЦИИ (для теста)
      console.log('📝 Создаем сообщение...');

      const messageData = {
        chat_id: chatId,
        sender_id: senderId,
        content: content,
        type: messageType,
        metadata: JSON.stringify(metadata),
        reply_to: replyToId,
        status: 'sent',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        read_by: '{}' // Пустой массив как JSON
      };

      const result = await this.db.query(
        `INSERT INTO messages (chat_id, sender_id, content, type, metadata, reply_to, status, created_at, updated_at, deleted_at, read_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
        [
          messageData.chat_id,
          messageData.sender_id,
          messageData.content,
          messageData.type,
          messageData.metadata,
          messageData.reply_to,
          messageData.status,
          messageData.created_at,
          messageData.updated_at,
          messageData.deleted_at,
          messageData.read_by
        ]
      );

      const message = result.rows[0];
      console.log(`✅ Сообщение создано: ID=${message.id}`);

      // 5. ОБНОВЛЯЕМ ЧАТ ВРУЧНУЮ (триггер должен это делать, но на всякий случай)
      console.log('🔄 Обновляем чат...');
      await Chat.updateLastMessage(chatId);

      // 6. УВЕЛИЧИВАЕМ СЧЕТЧИКИ ВРУЧНУЮ
      console.log('🔢 Обновляем счетчики непрочитанных...');
      await this.incrementUnreadCountsSimple(chatId, senderId);

      // 7. Сериализуем
      const serializedMessage = await this.serializeMessageWithDetails(message);

      console.log(`🎉 Сообщение успешно отправлено!`);

      return serializedMessage;

    } catch (error) {
      console.error('❌ Ошибка отправки сообщения:', error);
      throw new Error(`Не удалось отправить сообщение: ${error.message}`);
    }
  }

  // Добавьте этот метод в класс Message:
  async incrementUnreadCountsSimple(chatId, senderId) {
    try {
      console.log(`incrementUnreadCountsSimple: chat=${chatId}, exclude=${senderId}`);

      const result = await this.db.query(
        `UPDATE chat_members 
       SET unread_count = unread_count + 1
       WHERE chat_id = $1 AND user_id != $2
       RETURNING user_id, unread_count`,
        [chatId, senderId]
      );

      console.log(`✅ Обновлено ${result.rows.length} пользователей`);
      return result.rows;
    } catch (error) {
      console.error('Ошибка увеличения счетчиков:', error);
      return [];
    }
  }

  /**
   * Получает сообщения чата
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя (для проверки доступа)
   * @param {Object} options - Опции: limit, beforeId, afterId, withReplies
   * @returns {Array} Массив сообщений
   */
  // ИСПРАВЛЕННЫЙ Message.js - метод getChatMessages
async getChatMessages(chatId, userId, options = {}) {
  const {
    limit = 50,
    beforeId = null,
    afterId = null,
    withReplies = false
  } = options;

  // Проверяем, что пользователь является участником чата
  const isMember = await ChatMember.isMember(chatId, userId);
  if (!isMember) {
    throw new Error('Доступ к сообщениям чата запрещен');
  }

  try {
    let query = `
      SELECT m.*,
             u.username as sender_username,
             u.display_name as sender_display_name,
             u.avatar_url as sender_avatar_url
      FROM messages m
      JOIN users u ON m.sender_id = u.id  -- ИСПРАВЛЕНО: sender_id
      WHERE m.chat_id = $1 AND m.deleted_at IS NULL
    `;

    const queryParams = [chatId];
    let paramIndex = 2;

    // Фильтрация по beforeId (сообщения до указанного ID)
    if (beforeId) {
      query += ` AND m.id < $${paramIndex}`;
      queryParams.push(beforeId);
      paramIndex++;
    }

    // Фильтрация по afterId (сообщения после указанного ID)
    if (afterId) {
      query += ` AND m.id > $${paramIndex}`;
      queryParams.push(afterId);
      paramIndex++;
    }

    // Сортировка и лимит
    query += ` ORDER BY m.created_at DESC LIMIT $${paramIndex}`;
    queryParams.push(limit);

    const result = await this.db.query(query, queryParams);

    // Получаем сообщения в правильном порядке (от старых к новым)
    const messages = result.rows.reverse();

    // Сериализуем сообщения
    const serializedMessages = await Promise.all(
      messages.map(async (message) => {
        const serialized = this.serializeMessage(message);

        // Добавляем информацию о сообщении, на которое отвечаем
        if (withReplies && message.reply_to) {
          const repliedMessage = await this.getMessageReplyInfo(message.reply_to);
          serialized.reply_to_message = repliedMessage;
        }

        // Проверяем, прочитал ли текущий пользователь сообщение
        serialized.is_read = await this.isMessageReadByUser(message.id, userId);

        return serialized;
      })
    );

    return serializedMessages;
  } catch (error) {
    console.error('Ошибка получения сообщений чата:', error);
    throw error;
  }
}


  /**
   * Редактирует сообщение
   * @param {number} messageId - ID сообщения
   * @param {number} userId - ID пользователя
   * @param {string} newContent - Новый текст сообщения
   * @param {Object} newMetadata - Новые метаданные
   * @returns {Object} Обновленное сообщение
   */
  async editMessage(messageId, userId, newContent, newMetadata = null) {
    try {
      // Получаем сообщение
      const message = await this.findById(messageId);
      if (!message) {
        throw new Error('Сообщение не найдено');
      }

      // Проверяем, что пользователь является отправителем
      if (message.sender_id !== userId) {
        throw new Error('Недостаточно прав для редактирования сообщения');
      }

      // Проверяем, что сообщение не удалено
      if (message.deleted_at) {
        throw new Error('Нельзя редактировать удаленное сообщение');
      }

      // Проверяем лимит времени на редактирование (например, 15 минут)
      const editTimeLimit = 15 * 60 * 1000; // 15 минут в миллисекундах
      const messageTime = new Date(message.created_at).getTime();
      const currentTime = new Date().getTime();

      if (currentTime - messageTime > editTimeLimit) {
        throw new Error('Время редактирования сообщения истекло');
      }

      const updates = {
        content: newContent,
        updated_at: new Date()
      };

      if (newMetadata !== null) {
        updates.metadata = newMetadata;
      }

      const result = await this.db.query(
        `UPDATE messages 
         SET content = $1, metadata = $2, updated_at = $3
         WHERE id = $4
         RETURNING *`,
        [updates.content, JSON.stringify(updates.metadata || message.metadata), updates.updated_at, messageId]
      );

      if (result.rows.length === 0) {
        throw new Error('Не удалось обновить сообщение');
      }

      const updatedMessage = result.rows[0];

      // Сериализуем с дополнительной информацией
      const serializedMessage = await this.serializeMessageWithDetails(updatedMessage);

      return serializedMessage;
    } catch (error) {
      console.error('Ошибка редактирования сообщения:', error);
      throw error;
    }
  }

  /**
   * Удаляет сообщение (мягкое удаление)
   * @param {number} messageId - ID сообщения
   * @param {number} userId - ID пользователя
   * @param {boolean} hardDelete - Полное удаление (для администраторов)
   * @returns {boolean} Успешность операции
   */
  async deleteMessage(messageId, userId, hardDelete = false) {
    try {
      // Получаем сообщение
      const message = await this.findById(messageId);
      if (!message) {
        throw new Error('Сообщение не найдено');
      }

      // Проверяем права
      const canDelete = await this.canDeleteMessage(message, userId);
      if (!canDelete) {
        throw new Error('Недостаточно прав для удаления сообщения');
      }

      if (hardDelete) {
        // Полное удаление (только для администраторов)
        const result = await this.db.query(
          'DELETE FROM messages WHERE id = $1 RETURNING id',
          [messageId]
        );
        return result.rows.length > 0;
      } else {
        // Мягкое удаление
        const result = await this.db.query(
          'UPDATE messages SET deleted_at = CURRENT_TIMESTAMP WHERE id = $1 RETURNING id',
          [messageId]
        );
        return result.rows.length > 0;
      }
    } catch (error) {
      console.error('Ошибка удаления сообщения:', error);
      throw error;
    }
  }

  /**
   * Помечает сообщения как прочитанные
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @param {Array} messageIds - Массив ID сообщений для пометки
   * @returns {Object} Результат операции
   */
  async markMessagesAsRead(chatId, userId, messageIds = []) {
    // Проверяем, что пользователь является участником чата
    // ИСПРАВЛЕНО: Используем chat_members вместо chat_participants
    const isMember = await ChatMember.isMember(chatId, userId);
    if (!isMember) {
      throw new Error('Пользователь не является участником чата');
    }

    try {
      if (messageIds.length === 0) {
        // Помечаем все непрочитанные сообщения в чате как прочитанные
        return await this.markAllMessagesAsRead(chatId, userId);
      }

      // Начинаем транзакцию
      return await this.transaction(async (client) => {
        let markedCount = 0;

        for (const messageId of messageIds) {
          // Проверяем, что сообщение принадлежит указанному чату
          const message = await this.findById(messageId);
          if (!message || message.chat_id !== chatId) {
            continue;
          }

          // Проверяем, не прочитано ли уже сообщение
          if (await this.isMessageReadByUser(messageId, userId)) {
            continue;
          }

          // Добавляем пользователя в массив read_by
          const result = await client.query(
            `UPDATE messages 
             SET read_by = array_append(read_by, $1)
             WHERE id = $2 AND NOT ($1 = ANY(read_by))
             RETURNING id`,
            [userId, messageId]
          );

          if (result.rows.length > 0) {
            markedCount++;

            // Уменьшаем счетчик непрочитанных у пользователя
            await ChatMember.updateUnreadCount(chatId, userId, -1);
          }
        }

        // Обновляем последнее прочитанное сообщение
        if (markedCount > 0) {
          const lastMessageId = Math.max(...messageIds);
          await ChatMember.updateLastRead(chatId, userId, lastMessageId);
        }

        return {
          success: true,
          marked_count: markedCount
        };
      });
    } catch (error) {
      console.error('Ошибка пометки сообщений как прочитанных:', error);
      throw error;
    }
  }

  /**
   * Помечает все сообщения в чате как прочитанные
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {Object} Результат операции
   */
  async markAllMessagesAsRead(chatId, userId) {
    try {
      // Находим все непрочитанные сообщения пользователя в чате
      const query = `
        UPDATE messages 
        SET read_by = array_append(read_by, $1)
        WHERE chat_id = $2 
          AND NOT ($1 = ANY(read_by))
          AND sender_id != $1
          AND deleted_at IS NULL
        RETURNING id
      `;

      const result = await this.db.query(query, [userId, chatId]);
      const markedCount = result.rows.length;

      // Сбрасываем счетчик непрочитанных
      if (markedCount > 0) {
        await ChatMember.resetUnreadCount(chatId, userId);

        // Находим последнее сообщение в чате
        const lastMessage = await this.getLastMessage(chatId);
        if (lastMessage) {
          await ChatMember.updateLastRead(chatId, userId, lastMessage.id);
        }
      }

      return {
        success: true,
        marked_count: markedCount
      };
    } catch (error) {
      console.error('Ошибка пометки всех сообщений как прочитанных:', error);
      throw error;
    }
  }

  /**
   * Получает количество непрочитанных сообщений в чате для пользователя
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {number} Количество непрочитанных сообщений
   */
  async getUnreadCount(chatId, userId) {
    try {
      const query = `
        SELECT COUNT(*) as count
        FROM messages
        WHERE chat_id = $1
          AND sender_id != $2
          AND NOT ($2 = ANY(read_by))
          AND deleted_at IS NULL
      `;

      const result = await this.db.query(query, [chatId, userId]);
      return parseInt(result.rows[0].count);
    } catch (error) {
      console.error('Ошибка получения количества непрочитанных:', error);
      return 0;
    }
  }

  /**
   * Увеличивает счетчик непрочитанных у всех участников, кроме отправителя
   * @param {number} chatId - ID чата
   * @param {number} senderId - ID отправителя
   * @param {number} messageId - ID сообщения
   */
  async incrementUnreadCounts(chatId, senderId, messageId) {
    try {
      // Получаем всех участников чата, кроме отправителя
      // ИСПРАВЛЕНО: Используем chat_members вместо chat_participants
      const members = await ChatMember.getChatMembers(chatId);

      for (const member of members) {
        if (member.user_id !== senderId) {
          await ChatMember.updateUnreadCount(chatId, member.user_id, 1);
        }
      }
    } catch (error) {
      console.error('Ошибка увеличения счетчиков непрочитанных:', error);
    }
  }

  /**
   * Проверяет, может ли пользователь удалить сообщение
   * @param {Object} message - Объект сообщения
   * @param {number} userId - ID пользователя
   * @returns {boolean}
   */
  async canDeleteMessage(message, userId) {
    // Отправитель может удалить свое сообщение
    if (message.sender_id === userId) {
      return true;
    }

    // Администратор чата может удалить любое сообщение
    // ИСПРАВЛЕНО: Используем chat_members вместо chat_participants
    const isAdmin = await ChatMember.isAdmin(message.chat_id, userId);
    if (isAdmin) {
      return true;
    }

    return false;
  }

  /**
   * Проверяет, прочитал ли пользователь сообщение
   * @param {number} messageId - ID сообщения
   * @param {number} userId - ID пользователя
   * @returns {boolean}
   */
  async isMessageReadByUser(messageId, userId) {
    try {
      const query = `
        SELECT COUNT(*) as count
        FROM messages
        WHERE id = $1 AND $2 = ANY(read_by)
      `;

      const result = await this.db.query(query, [messageId, userId]);
      return parseInt(result.rows[0].count) > 0;
    } catch (error) {
      console.error('Ошибка проверки прочтения сообщения:', error);
      return false;
    }
  }

  /**
   * Получает информацию о сообщении, на которое отвечают
   * @param {number} replyToId - ID сообщения для ответа
   * @returns {Object|null} Информация о сообщении
   */
  async getMessageReplyInfo(replyToId) {
    try {
      const query = `
        SELECT m.id, m.content, m.type, m.sender_id,
               u.username as sender_username,
               u.display_name as sender_display_name
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE m.id = $1 AND m.deleted_at IS NULL
      `;

      const result = await this.db.query(query, [replyToId]);

      if (result.rows.length === 0) {
        return null;
      }

      const message = result.rows[0];
      return {
        id: message.id,
        content: message.type === 'text' ? message.content : `[${message.type}]`,
        sender_id: message.sender_id,
        sender_username: message.sender_username,
        sender_display_name: message.sender_display_name
      };
    } catch (error) {
      console.error('Ошибка получения информации о сообщении для ответа:', error);
      return null;
    }
  }

  /**
   * Получает последнее сообщение в чате
   * @param {number} chatId - ID чата
   * @returns {Object|null} Последнее сообщение
   */
  async getLastMessage(chatId) {
    try {
      const query = `
        SELECT m.*
        FROM messages m
        WHERE m.chat_id = $1 AND m.deleted_at IS NULL
        ORDER BY m.created_at DESC
        LIMIT 1
      `;

      const result = await this.db.query(query, [chatId]);

      if (result.rows.length === 0) {
        return null;
      }

      return this.serializeMessage(result.rows[0]);
    } catch (error) {
      console.error('Ошибка получения последнего сообщения:', error);
      return null;
    }
  }

  /**
   * Сериализует сообщение с дополнительной информацией об отправителе
   * @param {Object} message - Объект сообщения из БД
   * @returns {Object} Сериализованное сообщение
   */
  serializeMessage(message) {
    return {
      id: message.id,
      chat_id: message.chat_id,
      sender_id: message.sender_id,
      sender_username: message.sender_username,
      sender_display_name: message.sender_display_name,
      sender_avatar_url: message.sender_avatar_url,
      content: message.content,
      type: message.type,
      metadata: typeof message.metadata === 'string' ? JSON.parse(message.metadata) : message.metadata,
      reply_to: message.reply_to,
      status: message.status,
      created_at: message.created_at,
      updated_at: message.updated_at,
      deleted_at: message.deleted_at,
      is_edited: message.created_at.getTime() !== message.updated_at.getTime(),
      read_by: message.read_by || [],
      read_count: (message.read_by || []).length
    };
  }

  /**
   * Сериализует сообщение с полной информацией (включая отправителя)
   * @param {Object} message - Объект сообщения из БД
   * @returns {Object} Сериализованное сообщение с деталями
   */
  async serializeMessageWithDetails(message) {
    const serialized = this.serializeMessage(message);

    // Если нет информации об отправителе в сообщении, получаем её
    if (!serialized.sender_username) {
      const userInfo = await this.getUserInfo(message.sender_id);
      if (userInfo) {
        serialized.sender_username = userInfo.username;
        serialized.sender_display_name = userInfo.display_name;
        serialized.sender_avatar_url = userInfo.avatar_url;
      }
    }

    return serialized;
  }

  /**
   * Получает информацию о пользователе
   * @param {number} userId - ID пользователя
   * @returns {Object|null} Информация о пользователе
   */
  async getUserInfo(userId) {
    try {
      const query = `
        SELECT username, display_name, avatar_url
        FROM users
        WHERE id = $1
      `;

      const result = await this.db.query(query, [userId]);
      return result.rows.length > 0 ? result.rows[0] : null;
    } catch (error) {
      console.error('Ошибка получения информации о пользователе:', error);
      return null;
    }
  }

  /**
   * Получает минимальные данные о сообщении для списка
   * @param {Object} message - Объект сообщения
   * @returns {Object} Минимальные данные сообщения
   */
  serializeForList(message) {
    return {
      id: message.id,
      chat_id: message.chat_id,
      sender_id: message.sender_id,
      content: message.content.length > 100 ? message.content.substring(0, 100) + '...' : message.content,
      type: message.type,
      created_at: message.created_at,
      is_edited: message.created_at.getTime() !== message.updated_at.getTime()
    };
  }
}

module.exports = new Message();