// rest-api/src/controllers/message.controller.js
const { Message, Chat, ChatMember } = require('../../../shared/models');

module.exports = {
  // 🔹 ОТПРАВИТЬ СООБЩЕНИЕ
  sendMessage: async (req, res) => {
    try {
      const chatId = parseInt(req.params.chatId);
      const { content, type = 'text', metadata = {} } = req.body;

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      if (!content || content.trim() === '') {
        return res.status(400).json({
          success: false,
          error: 'Сообщение не может быть пустым'
        });
      }

      // Проверяем, что пользователь участник чата
      const isMember = await ChatMember.isMember(chatId, req.user.id);
      if (!isMember) {
        return res.status(403).json({
          success: false,
          error: 'Вы не являетесь участником этого чата'
        });
      }

      const message = await Message.create({
        chat_id: chatId,
        sender_id: req.user.id, // ИСПРАВЛЕНО: user_id -> sender_id
        content: content.trim(),
        type: type, // ИСПРАВЛЕНО: message_type -> type
        metadata: metadata || {}
      });

      // Обновляем время последнего сообщения в чате
      await Chat.updateLastMessage(chatId, message.id);

      res.json({
        success: true,
        message: {
          id: message.id,
          chatId: message.chat_id,
          userId: message.sender_id, // ИСПРАВЛЕНО: user_id -> sender_id
          content: message.content,
          type: message.type, // ИСПРАВЛЕНО: message_type -> type
          metadata: message.metadata,
          isEdited: message.is_edited || false,
          isDeleted: !!message.deleted_at,
          createdAt: message.created_at,
          updatedAt: message.updated_at
        }
      });
    } catch (error) {
      console.error('❌ Ошибка отправки сообщения:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при отправке сообщения: ' + error.message
      });
    }
  },

  // 🔹 ПОЛУЧИТЬ СООБЩЕНИЯ ЧАТА - ИСПРАВЛЕНО!
  getChatMessages: async (req, res) => {
    try {
      const chatId = parseInt(req.params.chatId);
      const { limit = 50, offset = 0, before = null } = req.query;

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      console.log(`📥 Загрузка сообщений для чата ${chatId}, limit=${limit}, offset=${offset}, user=${req.user.id}`);

      // Проверяем, что пользователь участник чата
      const isMember = await ChatMember.isMember(chatId, req.user.id);
      if (!isMember) {
        return res.status(403).json({
          success: false,
          error: 'Вы не являетесь участником этого чата'
        });
      }

      // ИСПРАВЛЕНО: Прямой SQL запрос с правильными именами полей
      const query = `
        SELECT 
          m.id,
          m.chat_id,
          m.sender_id,
          m.content,
          m.type,
          m.metadata,
          m.reply_to,
          m.status,
          m.created_at,
          m.updated_at,
          m.deleted_at,
          m.read_by,
          u.username as sender_username,
          u.display_name as sender_display_name,
          u.avatar_url as sender_avatar_url
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE m.chat_id = $1 
          AND m.deleted_at IS NULL
        ORDER BY m.created_at DESC
        LIMIT $2 OFFSET $3
      `;

      const result = await Message.db.query(query, [
        chatId,
        parseInt(limit),
        parseInt(offset)
      ]);

      console.log(`✅ Найдено сообщений: ${result.rows.length}`);

      // Форматируем сообщения для ответа
      const messages = result.rows.map(msg => ({
        id: msg.id,
        chatId: msg.chat_id,
        userId: msg.sender_id,
        content: msg.content,
        type: msg.type || 'text',
        metadata: msg.metadata || {},
        replyTo: msg.reply_to,
        status: msg.status || 'sent',
        isEdited: msg.created_at !== msg.updated_at,
        isDeleted: !!msg.deleted_at,
        createdAt: msg.created_at,
        updatedAt: msg.updated_at,
        readBy: msg.read_by || [],
        sender: {
          id: msg.sender_id,
          username: msg.sender_username,
          displayName: msg.sender_display_name,
          avatarUrl: msg.sender_avatar_url
        }
      }));

      res.json({
        success: true,
        messages: messages,
        pagination: {
          limit: parseInt(limit),
          offset: parseInt(offset),
          hasMore: result.rows.length === parseInt(limit)
        }
      });

    } catch (error) {
      console.error('❌ Ошибка получения сообщений:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при получении сообщений: ' + error.message
      });
    }
  },

  // 🔹 РЕДАКТИРОВАТЬ СООБЩЕНИЕ
  editMessage: async (req, res) => {
    try {
      const messageId = parseInt(req.params.messageId);
      const { content } = req.body;

      if (isNaN(messageId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID сообщения'
        });
      }

      if (!content || content.trim() === '') {
        return res.status(400).json({
          success: false,
          error: 'Сообщение не может быть пустым'
        });
      }

      const message = await Message.findById(messageId);
      if (!message) {
        return res.status(404).json({
          success: false,
          error: 'Сообщение не найдено'
        });
      }

      // Проверяем, что пользователь - автор сообщения
      if (message.sender_id !== req.user.id) { // ИСПРАВЛЕНО: user_id -> sender_id
        return res.status(403).json({
          success: false,
          error: 'Вы можете редактировать только свои сообщения'
        });
      }

      // Проверяем, что пользователь все еще участник чата
      const isMember = await ChatMember.isMember(message.chat_id, req.user.id);
      if (!isMember) {
        return res.status(403).json({
          success: false,
          error: 'Вы не являетесь участником этого чата'
        });
      }

      // Обновляем метаданные
      const currentMetadata = typeof message.metadata === 'string' 
        ? JSON.parse(message.metadata) 
        : (message.metadata || {});

      const updatedMetadata = {
        ...currentMetadata,
        editedAt: new Date().toISOString(),
        editCount: (currentMetadata.editCount || 0) + 1
      };

      // ИСПРАВЛЕНО: Прямой SQL запрос для обновления
      const updateQuery = `
        UPDATE messages 
        SET content = $1, metadata = $2, updated_at = NOW()
        WHERE id = $3
        RETURNING *
      `;

      const updateResult = await Message.db.query(updateQuery, [
        content.trim(),
        updatedMetadata,
        messageId
      ]);

      const updatedMessage = updateResult.rows[0];

      res.json({
        success: true,
        message: {
          id: updatedMessage.id,
          content: updatedMessage.content,
          isEdited: true,
          metadata: updatedMessage.metadata,
          updatedAt: updatedMessage.updated_at
        }
      });
    } catch (error) {
      console.error('❌ Ошибка редактирования сообщения:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при редактировании сообщения: ' + error.message
      });
    }
  },

  // 🔹 УДАЛИТЬ СООБЩЕНИЕ (мягкое удаление)
  deleteMessage: async (req, res) => {
    try {
      const messageId = parseInt(req.params.messageId);

      if (isNaN(messageId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID сообщения'
        });
      }

      const message = await Message.findById(messageId);
      if (!message) {
        return res.status(404).json({
          success: false,
          error: 'Сообщение не найдено'
        });
      }

      // Проверяем, что пользователь - автор сообщения или админ чата
      if (message.sender_id !== req.user.id) { // ИСПРАВЛЕНО: user_id -> sender_id
        const isAdmin = await ChatMember.isAdmin(message.chat_id, req.user.id);
        if (!isAdmin) {
          return res.status(403).json({
            success: false,
            error: 'Вы можете удалять только свои сообщения'
          });
        }
      }

      // Проверяем, что пользователь все еще участник чата
      const isMember = await ChatMember.isMember(message.chat_id, req.user.id);
      if (!isMember) {
        return res.status(403).json({
          success: false,
          error: 'Вы не являетесь участником этого чата'
        });
      }

      // Мягкое удаление
      await Message.db.query(
        'UPDATE messages SET deleted_at = NOW() WHERE id = $1',
        [messageId]
      );

      res.json({
        success: true,
        message: 'Сообщение удалено'
      });
    } catch (error) {
      console.error('❌ Ошибка удаления сообщения:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при удалении сообщения: ' + error.message
      });
    }
  },

  // 🔹 ПОЛУЧИТЬ ИНФОРМАЦИЮ О СООБЩЕНИИ
  getMessage: async (req, res) => {
    try {
      const messageId = parseInt(req.params.messageId);

      if (isNaN(messageId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID сообщения'
        });
      }

      // ИСПРАВЛЕНО: JOIN с users для получения информации об отправителе
      const query = `
        SELECT 
          m.*,
          u.username as sender_username,
          u.display_name as sender_display_name,
          u.avatar_url as sender_avatar_url
        FROM messages m
        JOIN users u ON m.sender_id = u.id
        WHERE m.id = $1 AND m.deleted_at IS NULL
      `;

      const result = await Message.db.query(query, [messageId]);

      if (result.rows.length === 0) {
        return res.status(404).json({
          success: false,
          error: 'Сообщение не найдено'
        });
      }

      const message = result.rows[0];

      // Проверяем, что пользователь участник чата
      const isMember = await ChatMember.isMember(message.chat_id, req.user.id);
      if (!isMember) {
        return res.status(403).json({
          success: false,
          error: 'Вы не являетесь участником этого чата'
        });
      }

      res.json({
        success: true,
        message: {
          id: message.id,
          chatId: message.chat_id,
          userId: message.sender_id,
          content: message.content,
          type: message.type,
          metadata: message.metadata,
          replyTo: message.reply_to,
          status: message.status,
          isEdited: message.created_at !== message.updated_at,
          isDeleted: !!message.deleted_at,
          createdAt: message.created_at,
          updatedAt: message.updated_at,
          readBy: message.read_by || [],
          sender: {
            id: message.sender_id,
            username: message.sender_username,
            displayName: message.sender_display_name,
            avatarUrl: message.sender_avatar_url
          }
        }
      });
    } catch (error) {
      console.error('❌ Ошибка получения сообщения:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при получении сообщения: ' + error.message
      });
    }
  },

  // 🔹 ПОМЕТИТЬ СООБЩЕНИЯ КАК ПРОЧИТАННЫЕ
  markAsRead: async (req, res) => {
    try {
      const chatId = parseInt(req.params.chatId);
      const { messageId, messageIds } = req.body;

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      // Проверяем, что пользователь участник чата
      const isMember = await ChatMember.isMember(chatId, req.user.id);
      if (!isMember) {
        return res.status(403).json({
          success: false,
          error: 'Вы не являетесь участником этого чата'
        });
      }

      const idsToMark = messageIds || (messageId ? [messageId] : []);

      if (idsToMark.length === 0) {
        // Помечаем все сообщения как прочитанные
        await Message.db.query(
          `UPDATE messages 
           SET read_by = array_append(read_by, $1)
           WHERE chat_id = $2 
             AND sender_id != $1
             AND NOT ($1 = ANY(read_by))
             AND deleted_at IS NULL`,
          [req.user.id, chatId]
        );
      } else {
        // Помечаем конкретные сообщения
        await Message.db.query(
          `UPDATE messages 
           SET read_by = array_append(read_by, $1)
           WHERE id = ANY($2::int[])
             AND NOT ($1 = ANY(read_by))`,
          [req.user.id, idsToMark]
        );
      }

      res.json({
        success: true,
        message: 'Сообщения отмечены как прочитанные'
      });
    } catch (error) {
      console.error('❌ Ошибка отметки сообщений:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при отметке сообщений как прочитанных: ' + error.message
      });
    }
  }
};