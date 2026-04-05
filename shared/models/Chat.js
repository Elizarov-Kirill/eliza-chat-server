// shared/models/Chat.js
const BaseModel = require('./base/BaseModel');
const ChatMember = require('./ChatMember');

/**
 * Модель для работы с чатами
 * Управляет созданием, поиском и управлением чатами
 */
class Chat extends BaseModel {
  constructor() {
    super('chats'); // Используем существующую таблицу
  }

  /**
   * Создает новый чат
   * @param {number} creatorId - ID создателя чата
   * @param {Array} participants - Массив ID участников
   * @param {string} chatType - Тип чата: 'private', 'group', 'channel'
   * @param {string} name - Название чата (для групповых)
   * @param {string} avatarUrl - URL аватарки чата
   * @returns {Object} Созданный чат с участниками
   */
  async createChat(creatorId, participants, chatType = 'private', name = null, avatarUrl = null) {
    // Валидация входных данных
    if (!creatorId || !participants || !Array.isArray(participants)) {
      throw new Error('Неверные параметры для создания чата');
    }

    // Проверяем, что создатель есть в списке участников
    if (!participants.includes(creatorId)) {
      participants.push(creatorId);
    }

    if (chatType === 'private' && participants.length !== 2) {
      throw new Error('Приватный чат должен содержать ровно 2 участника');
    }

    if (chatType === 'group' && !name) {
      throw new Error('Групповой чат должен иметь название');
    }

    const now = new Date();

    try {
      // НАЧИНАЕМ ТРАНЗАКЦИЮ
      return await this.transaction(async (client) => {
        // 1. ДЛЯ ПРИВАТНОГО ЧАТА: сначала проверяем, не существует ли уже такой
        if (chatType === 'private') {
          const existingChat = await this.findPrivateChat(participants[0], participants[1]);
          if (existingChat) {
            // Получаем участников существующего чата
            const members = await ChatMember.getChatMembers(existingChat.id);
            return {
              ...existingChat,
              members: members
            };
          }
        }

        // 2. ПОДГОТАВЛИВАЕМ ДАННЫЕ ДЛЯ ЧАТА
        const chatData = {
          name: name,
          type: chatType,
          avatar_url: avatarUrl,
          created_by: creatorId,
          created_at: now,
          updated_at: now,
          last_message_at: null
        };

        // Для приватного чата генерируем уникальное имя
        if (chatType === 'private') {
          const sortedParticipants = [...participants].sort((a, b) => a - b);
          chatData.name = `private_${sortedParticipants[0]}_${sortedParticipants[1]}`;
        }

        // 3. СОЗДАЕМ ЧАТ (используем клиент транзакции)
        const chatResult = await client.query(
          `INSERT INTO chats (name, type, avatar_url, created_by, created_at, updated_at, last_message_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [
            chatData.name,
            chatData.type,
            chatData.avatar_url,
            chatData.created_by,
            chatData.created_at,
            chatData.updated_at,
            chatData.last_message_at
          ]
        );

        const chat = chatResult.rows[0];

        // 4. ДОБАВЛЯЕМ УЧАСТНИКОВ (используем тот же клиент транзакции)
        const members = [];
        for (const participantId of participants) {
          let role = 'member';

          // Создателю присваиваем роль 'owner' для групповых чатов
          // Для приватных чатов оба участника - 'member'
          if (chatType !== 'private' && participantId === creatorId) {
            role = 'owner';
          }

          // Используем client.query для работы в транзакции
          const memberResult = await client.query(
            `INSERT INTO chat_members (chat_id, user_id, role, joined_at, unread_count)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [chat.id, participantId, role, now, 0]
          );

          members.push(this.serializeChatMember(memberResult.rows[0]));
        }

        const serializedChat = this.serializeChat(chat);
        serializedChat.members = members;

        return serializedChat;
      });
    } catch (error) {
      console.error('Ошибка создания чата:', error);

      // Проверяем, не существует ли уже приватный чат
      if (chatType === 'private' && error.code === '23505') { // unique_violation
        // Пытаемся найти существующий приватный чат
        const existingChat = await this.findPrivateChat(participants[0], participants[1]);
        if (existingChat) {
          const members = await ChatMember.getChatMembers(existingChat.id);
          return {
            ...existingChat,
            members: members
          };
        }
      }

      throw new Error(`Не удалось создать чат: ${error.message}`);
    }
  }

  serializeChatMember(member) {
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
   * Получает все чаты пользователя с участниками
   * @param {number} userId - ID пользователя
   * @param {Object} options - Опции пагинации и фильтрации
   * @returns {Array} Массив чатов пользователя
   */
  async getUserChats(userId, options = {}) {
    const { page = 1, perPage = 50, withMembers = false } = options;
    const offset = (page - 1) * perPage;

    try {
      const query = `
        SELECT c.*
        FROM chats c
        INNER JOIN chat_members cm ON c.id = cm.chat_id
        WHERE cm.user_id = $1
        ORDER BY
          COALESCE(c.last_message_at, c.created_at) DESC,
          c.updated_at DESC
        LIMIT $2 OFFSET $3
      `;

      const result = await this.db.query(query, [userId, perPage, offset]);

      const chats = await Promise.all(
        result.rows.map(async (chat) => {
          const serializedChat = this.serializeChat(chat);

          // Добавляем количество непрочитанных сообщений
          serializedChat.unread_count = await ChatMember.getMember(chat.id, userId)
            .then(member => member ? member.unread_count : 0);

          // Если запрошены участники
          if (withMembers) {
            const members = await ChatMember.getChatMembers(chat.id);
            serializedChat.members = members;
          }

          return serializedChat;
        })
      );

      return chats;
    } catch (error) {
      console.error('Ошибка получения чатов пользователя:', error);
      return [];
    }
  }

  /**
   * Получает чат с информацией об участниках
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя (для проверки доступа)
   * @returns {Object} Чат с участниками или null
   */
  async getChatWithMembers(chatId, userId) {
    try {
      // Проверяем, является ли пользователь участником чата
      const isMember = await ChatMember.isMember(chatId, userId);

      if (!isMember) {
        throw new Error('Доступ к чату запрещен');
      }

      // Получаем информацию о чате
      const chatResult = await this.db.query(
        'SELECT * FROM chats WHERE id = $1',
        [chatId]
      );

      if (chatResult.rows.length === 0) {
        return null;
      }

      const chat = chatResult.rows[0];

      // Получаем участников чата
      const members = await ChatMember.getChatMembers(chatId);

      // Получаем количество непрочитанных для текущего пользователя
      const userMember = await ChatMember.getMember(chatId, userId);
      const unreadCount = userMember ? userMember.unread_count : 0;

      const serializedChat = this.serializeChat(chat);
      serializedChat.members = members;
      serializedChat.unread_count = unreadCount;
      serializedChat.user_role = userMember ? userMember.role : null;

      return serializedChat;
    } catch (error) {
      console.error('Ошибка получения чата с участниками:', error);
      throw error;
    }
  }

  /**
   * Получает чат с полной информацией (участники, пользователи, последнее сообщение)
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя (для проверки доступа)
   * @returns {Object} Чат с полной информацией или null
   */
  async getChatWithDetails(chatId, userId) {
    try {
      // Проверяем, является ли пользователь участником чата
      const isMember = await ChatMember.isMember(chatId, userId);

      if (!isMember) {
        console.log(`❌ Пользователь ${userId} не является участником чата ${chatId}`);
        return null;
      }

      // Получаем информацию о чате
      const chatResult = await this.db.query(
        'SELECT * FROM chats WHERE id = $1',
        [chatId]
      );

      if (chatResult.rows.length === 0) {
        return null;
      }

      const chat = chatResult.rows[0];

      // Получаем участников чата с информацией о пользователях
      const membersQuery = `
        SELECT 
          cm.id,
          cm.chat_id,
          cm.user_id,
          cm.role,
          cm.joined_at,
          cm.unread_count,
          u.id as user_id,
          u.username,
          u.display_name,
          u.avatar_url,
          u.is_online,
          u.last_seen
        FROM chat_members cm
        INNER JOIN users u ON cm.user_id = u.id
        WHERE cm.chat_id = $1
        ORDER BY cm.joined_at ASC
      `;

      const membersResult = await this.db.query(membersQuery, [chatId]);

      const members = membersResult.rows.map(row => ({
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
          last_seen: row.last_seen
        }
      }));

      // Получаем последнее сообщение - ИСПРАВЛЕНО с sender_id
      const lastMessageQuery = `
        SELECT 
          m.id,
          m.content,
          m.type,
          m.created_at,
          m.sender_id,
          u.username as sender_username,
          u.display_name as sender_display_name
        FROM messages m
        LEFT JOIN users u ON m.sender_id = u.id
        WHERE m.chat_id = $1
        ORDER BY m.created_at DESC
        LIMIT 1
      `;

      const lastMessageResult = await this.db.query(lastMessageQuery, [chatId]);
      const lastMessage = lastMessageResult.rows[0] || null;

      // Находим роль текущего пользователя
      const currentUserMember = members.find(m => m.user_id === userId);

      // Сериализуем ответ
      return {
        id: chat.id,
        type: chat.type,
        name: chat.name,
        description: chat.description,
        avatar_url: chat.avatar_url,
        created_by: chat.created_by,
        created_at: chat.created_at,
        updated_at: chat.updated_at,
        last_message_at: chat.last_message_at,
        members: members,
        last_message: lastMessage ? {
          id: lastMessage.id,
          content: lastMessage.content,
          type: lastMessage.type,
          created_at: lastMessage.created_at,
          user_id: lastMessage.sender_id,
          sender_name: lastMessage.sender_display_name || lastMessage.sender_username
        } : null,
        user_role: currentUserMember ? currentUserMember.role : null,
        unread_count: currentUserMember ? currentUserMember.unread_count : 0
      };
    } catch (error) {
      console.error('❌ Ошибка в getChatWithDetails:', error);
      throw error;
    }
  }

  /**
   * Обновляет время последнего сообщения в чате
   * @param {number} chatId - ID чата
   * @returns {boolean} Успешность операции
   */
  async updateLastMessage(chatId) {
    try {
      const result = await this.db.query(
        `UPDATE chats
         SET last_message_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1
         RETURNING *`,
        [chatId]
      );

      return result.rows.length > 0;
    } catch (error) {
      console.error('Ошибка обновления времени последнего сообщения:', error);
      return false;
    }
  }

  /**
   * Находит приватный чат между двумя пользователями
   * @param {number} userId1 - ID первого пользователя
   * @param {number} userId2 - ID второго пользователя
   * @returns {Object|null} Найденный чат или null
   */
  async findPrivateChat(userId1, userId2) {
    try {
      // Генерируем имя приватного чата в том же формате, что и при создании
      const sortedIds = [userId1, userId2].sort((a, b) => a - b);
      const chatName = `private_${sortedIds[0]}_${sortedIds[1]}`;

      const query = `
        SELECT c.*
        FROM chats c
        WHERE c.type = 'private'
          AND c.name = $1
      `;

      const result = await this.db.query(query, [chatName]);

      if (result.rows.length > 0) {
        return this.serializeChat(result.rows[0]);
      }

      return null;
    } catch (error) {
      console.error('Ошибка поиска приватного чата:', error);
      return null;
    }
  }

  /**
   * Добавляет участника в чат
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @param {string} role - Роль участника
   * @param {number} inviterId - ID пользователя, который приглашает
   * @returns {Object} Добавленный участник
   */
  async addMember(chatId, userId, role = 'member', inviterId = null) {
    try {
      // Проверяем, что чат существует
      const chat = await this.findById(chatId);
      if (!chat) {
        throw new Error('Чат не найден');
      }

      // Проверяем тип чата (в приватный нельзя добавить участников)
      if (chat.type === 'private') {
        throw new Error('Нельзя добавить участника в приватный чат');
      }

      // Проверяем права приглашающего
      if (inviterId) {
        const canInvite = await this.canInviteMember(chatId, inviterId);
        if (!canInvite) {
          throw new Error('Недостаточно прав для добавления участника');
        }
      }

      // Добавляем участника
      const member = await ChatMember.addMember(chatId, userId, role);

      // Обновляем время изменения чата
      await this.updateUpdatedAt(chatId);

      return member;
    } catch (error) {
      console.error('Ошибка добавления участника:', error);
      throw error;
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
      // Проверяем, что чат существует
      const chat = await this.findById(chatId);
      if (!chat) {
        throw new Error('Чат не найден');
      }

      // Удаляем участника
      const result = await ChatMember.removeMember(chatId, userId, removerId);

      if (result) {
        // Обновляем время изменения чата
        await this.updateUpdatedAt(chatId);

        // Если это приватный чат и остался 1 участник, удаляем чат полностью
        if (chat.type === 'private') {
          const memberCount = await ChatMember.getMemberCount(chatId);
          if (memberCount < 2) {
            await this.delete(chatId);
          }
        }
      }

      return result;
    } catch (error) {
      console.error('Ошибка удаления участника:', error);
      throw error;
    }
  }

  /**
   * Получает участников чата
   * @param {number} chatId - ID чата
   * @returns {Array} Массив участников
   */
  async getChatMembers(chatId) {
    try {
      return await ChatMember.getChatMembers(chatId);
    } catch (error) {
      console.error('Ошибка получения участников чата:', error);
      return [];
    }
  }

  /**
   * Проверяет, может ли пользователь приглашать участников в чат
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {boolean}
   */
  async canInviteMember(chatId, userId) {
    try {
      // Только админы и владельцы могут приглашать
      return await ChatMember.isAdmin(chatId, userId);
    } catch (error) {
      console.error('Ошибка проверки прав на приглашение:', error);
      return false;
    }
  }

  /**
   * Обновляет информацию о чате
   * @param {number} chatId - ID чата
   * @param {Object} updates - Обновляемые поля
   * @param {number} userId - ID пользователя (для проверки прав)
   * @returns {Object|null} Обновленный чат
   */
  async updateChat(chatId, updates, userId) {
    // Проверяем права (только создатель или админ может обновлять)
    const canUpdate = await this.canUpdateChat(chatId, userId);

    if (!canUpdate) {
      throw new Error('Недостаточно прав для обновления чата');
    }

    const allowedUpdates = ['name', 'avatar_url', 'type'];
    const updateFields = [];
    const updateValues = [];
    let paramIndex = 1;

    // Формируем SET часть запроса
    for (const [field, value] of Object.entries(updates)) {
      if (allowedUpdates.includes(field) && value !== undefined) {
        updateFields.push(`${field} = $${paramIndex}`);
        updateValues.push(value);
        paramIndex++;
      }
    }

    if (updateFields.length === 0) {
      throw new Error('Нет полей для обновления');
    }

    // Добавляем updated_at
    updateFields.push(`updated_at = $${paramIndex}`);
    updateValues.push(new Date());
    paramIndex++;

    // Добавляем ID чата
    updateValues.push(chatId);

    try {
      const query = `
        UPDATE chats
        SET ${updateFields.join(', ')}
        WHERE id = $${paramIndex}
        RETURNING *
      `;

      const result = await this.db.query(query, updateValues);

      return result.rows.length > 0 ? this.serializeChat(result.rows[0]) : null;
    } catch (error) {
      console.error('Ошибка обновления чата:', error);
      throw error;
    }
  }

  /**
   * Проверяет, может ли пользователь обновлять чат
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя
   * @returns {boolean}
   */
  async canUpdateChat(chatId, userId) {
    try {
      // Для приватных чатов обновление запрещено
      const chat = await this.findById(chatId);
      if (!chat || chat.type === 'private') {
        return false;
      }

      // Для групповых чатов проверяем, является ли пользователь администратором
      return await ChatMember.isAdmin(chatId, userId);
    } catch (error) {
      console.error('Ошибка проверки прав на обновление чата:', error);
      return false;
    }
  }

  /**
   * Удаляет чат
   * @param {number} chatId - ID чата
   * @param {number} userId - ID пользователя (для проверки прав)
   * @returns {boolean} Успешность операции
   */
  async deleteChat(chatId, userId) {
    const canDelete = await this.canUpdateChat(chatId, userId);

    if (!canDelete) {
      throw new Error('Недостаточно прав для удаления чата');
    }

    try {
      // Удаляем всех участников (каскадно, если настроены внешние ключи)
      // Или через отдельный запрос
      await this.db.query('DELETE FROM chat_members WHERE chat_id = $1', [chatId]);

      // Удаляем чат
      const result = await this.delete(chatId);

      return result;
    } catch (error) {
      console.error('Ошибка удаления чата:', error);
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
      const member = await ChatMember.getMember(chatId, userId);
      return member ? member.unread_count : 0;
    } catch (error) {
      console.error('Ошибка получения количества непрочитанных:', error);
      return 0;
    }
  }

  /**
   * Обновляет время изменения чата
   * @param {number} chatId - ID чата
   */
  async updateUpdatedAt(chatId) {
    try {
      await this.db.query(
        'UPDATE chats SET updated_at = CURRENT_TIMESTAMP WHERE id = $1',
        [chatId]
      );
    } catch (error) {
      console.error('Ошибка обновления времени изменения:', error);
    }
  }

  /**
   * Сериализует объект чата для безопасного возврата клиенту
   * @param {Object} chat - Объект чата из БД
   * @returns {Object} Сериализованный чат
   */
  serializeChat(chat) {
    return {
      id: chat.id,
      name: chat.name,
      type: chat.type,
      avatar_url: chat.avatar_url,
      created_by: chat.created_by,
      created_at: chat.created_at,
      updated_at: chat.updated_at,
      last_message_at: chat.last_message_at,
      unread_count: 0,
      is_member: true
    };
  }

  /**
   * Получает минимальные данные о чате для списка
   * @param {Object} chat - Объект чата из БД
   * @returns {Object} Минимальные данные чата
   */
  serializeForList(chat) {
    return {
      id: chat.id,
      name: chat.name,
      type: chat.type,
      avatar_url: chat.avatar_url,
      last_message_at: chat.last_message_at,
      unread_count: 0
    };
  }

  /**
   * Получает публичные данные о чате (без sensitive информации)
   * @param {Object} chat - Объект чата из БД
   * @returns {Object} Публичные данные чата
   */
  toPublicJSON(chat) {
    return {
      id: chat.id,
      name: chat.name,
      type: chat.type,
      avatar_url: chat.avatar_url,
      created_at: chat.created_at,
      member_count: 0
    };
  }
}

module.exports = new Chat();
