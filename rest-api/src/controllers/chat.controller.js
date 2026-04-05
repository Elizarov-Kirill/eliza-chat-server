const { Chat, ChatMember, User } = require('../../../shared/models');

module.exports = {
  // 🔹 СОЗДАНИЕ ЧАТА (ИСПРАВЛЕНО - с проверкой на дубликаты)
  createChat: async (req, res) => {
    try {
      const { type, name, description, userIds } = req.body;
      const creatorId = req.user.id;

      console.log('📨 DEBUG createChat:', { 
        type, 
        name, 
        description, 
        userIds, 
        creatorId
      });

      // Валидация
      if (!type || !['private', 'group', 'channel'].includes(type)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный тип чата. Допустимые типы: private, group, channel'
        });
      }

      // Для приватного чата нужен ровно один другой пользователь
      if (type === 'private') {
        if (!userIds || userIds.length !== 1) {
          return res.status(400).json({
            success: false,
            error: 'Приватный чат должен содержать ровно одного другого пользователя'
          });
        }

        const otherUserId = userIds[0];

        // Проверяем, что другой пользователь существует
        const otherUser = await User.findById(otherUserId);
        if (!otherUser) {
          return res.status(404).json({
            success: false,
            error: `Пользователь с ID ${otherUserId} не найден`
          });
        }

        // ИСПРАВЛЕНИЕ: Проверяем существующий приватный чат между пользователями
        console.log(`🔍 Проверка существующего приватного чата между ${creatorId} и ${otherUserId}`);
        const existingChat = await Chat.findPrivateChat(creatorId, otherUserId);
        
        if (existingChat) {
          console.log(`✅ Найден существующий приватный чат: id=${existingChat.id}`);
          
          // Получаем полную информацию о чате
          const chatWithDetails = await Chat.getChatWithDetails(existingChat.id, creatorId);
          
          return res.json({
            success: true,
            chat: chatWithDetails,
            message: 'Найден существующий чат'
          });
        }
        
        console.log('❌ Существующий приватный чат не найден, создаем новый');
      }

      // Для группового чата нужны участники
      if (type === 'group' && (!userIds || userIds.length < 1)) {
        return res.status(400).json({
          success: false,
          error: 'Групповой чат должен содержать хотя бы одного другого пользователя'
        });
      }

      // Создаем чат
      const chatData = {
        type,
        name: name || (type === 'private' ? 'Private Chat' : 'New Chat'),
        description: description || null,
        created_by: creatorId,
        created_at: new Date(),
        updated_at: new Date()
      };

      const chat = await Chat.create(chatData);
      console.log('✅ Чат создан в БД:', { id: chat.id, name: chat.name });

      // Добавляем создателя как владельца
      try {
        await ChatMember.addMember(chat.id, creatorId, 'owner');
        console.log('✅ Владелец добавлен:', creatorId);
      } catch (ownerError) {
        console.error('❌ Ошибка добавления владельца:', ownerError.message);
        // Продолжаем, так как чат уже создан
      }

      // Добавляем других участников
      if (userIds && userIds.length > 0) {
        console.log('👥 Добавляем других участников:', userIds);
        
        for (const userId of userIds) {
          // Пропускаем создателя - он уже добавлен
          if (userId === creatorId) {
            console.log(`⏭️ Пропускаем создателя: ${userId}`);
            continue;
          }
          
          try {
            await ChatMember.addMember(chat.id, userId, 'member');
            console.log(`✅ Участник добавлен: ${userId}`);
          } catch (error) {
            if (error.code === '23505') { // unique_violation
              console.log(`⚠️ Участник уже в чате: ${userId}`);
            } else {
              console.error(`❌ Ошибка добавления участника ${userId}:`, error.message);
            }
          }
        }
      }

      // Получаем полную информацию о созданном чате
      const chatWithDetails = await Chat.getChatWithDetails(chat.id, creatorId);

      const response = {
        success: true,
        chat: chatWithDetails,
        message: type === 'private' ? 'Приватный чат создан' : 'Чат создан'
      };

      console.log('🎉 Чат успешно создан:', response);
      res.json(response);

    } catch (error) {
      console.error('💥 Ошибка создания чата:', error);
      console.error('💥 Stack trace:', error.stack);
      
      res.status(500).json({
        success: false,
        error: 'Ошибка при создании чата: ' + error.message
      });
    }
  },

  // 🔹 ПОЛУЧЕНИЕ ВСЕХ ЧАТОВ ПОЛЬЗОВАТЕЛЯ
  getUserChats: async (req, res) => {
    try {
      const userId = req.user.id;
      console.log('📨 DEBUG getUserChats для пользователя:', userId);
      
      const chats = await Chat.getUserChats(userId);

      console.log('✅ Найдено чатов:', chats?.length || 0);
      
      // Форматируем ответ
      const formattedChats = chats.map(chat => ({
        id: chat.id,
        type: chat.type,
        name: chat.name,
        description: chat.description,
        avatar_url: chat.avatar_url,
        created_by: chat.created_by,
        created_at: chat.created_at,
        updated_at: chat.updated_at,
        last_message_at: chat.last_message_at,
        last_message: chat.last_message ? {
          id: chat.last_message.id,
          content: chat.last_message.content,
          sender_id: chat.last_message.sender_id,
          sender_name: chat.last_message.sender_name,
          created_at: chat.last_message.created_at
        } : null,
        unread_count: chat.unread_count || 0,
        members_count: chat.members_count || 0
      }));

      res.json({
        success: true,
        chats: formattedChats
      });
    } catch (error) {
      console.error('💥 Ошибка получения чатов:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при получении чатов: ' + error.message
      });
    }
  },

  // 🔹 ПОЛУЧЕНИЕ ЧАТА ПО ID
  getChatById: async (req, res) => {
    try {
      const chatId = parseInt(req.params.id);
      const userId = req.user.id;

      console.log('📨 DEBUG getChatById:', { chatId, userId });

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      // Получаем чат с деталями
      const chat = await Chat.getChatWithDetails(chatId, userId);

      if (!chat) {
        console.log('❌ Чат не найден:', chatId);
        return res.status(404).json({
          success: false,
          error: 'Чат не найден'
        });
      }

      // Проверяем, что пользователь участник чата
      const isMember = await ChatMember.isMember(chatId, userId);
      if (!isMember) {
        console.log('❌ Пользователь не участник чата:', { chatId, userId });
        return res.status(403).json({
          success: false,
          error: 'Вы не являетесь участником этого чата'
        });
      }

      console.log('✅ Чат найден:', { id: chat.id, name: chat.name });

      res.json({
        success: true,
        chat: chat
      });
    } catch (error) {
      console.error('💥 Ошибка получения чата:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при получении чата: ' + error.message
      });
    }
  },

  // 🔹 ОБНОВЛЕНИЕ ЧАТА
  updateChat: async (req, res) => {
    try {
      const chatId = parseInt(req.params.id);
      const { name, description, avatar_url } = req.body;
      const userId = req.user.id;

      console.log('📨 DEBUG updateChat:', { chatId, name, description, avatar_url, userId });

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      // Проверяем права администратора
      const isAdmin = await ChatMember.isAdmin(chatId, userId);
      if (!isAdmin) {
        console.log('❌ Нет прав администратора:', { chatId, userId });
        return res.status(403).json({
          success: false,
          error: 'Требуются права администратора для обновления чата'
        });
      }

      const updates = {};
      if (name !== undefined) updates.name = name;
      if (description !== undefined) updates.description = description;
      if (avatar_url !== undefined) updates.avatar_url = avatar_url;
      updates.updated_at = new Date();

      const updatedChat = await Chat.update(chatId, updates);
      
      if (!updatedChat) {
        return res.status(404).json({
          success: false,
          error: 'Чат не найден'
        });
      }

      console.log('✅ Чат обновлен:', updatedChat);

      res.json({
        success: true,
        message: 'Чат обновлен успешно',
        chat: {
          id: updatedChat.id,
          name: updatedChat.name,
          description: updatedChat.description,
          avatar_url: updatedChat.avatar_url,
          updated_at: updatedChat.updated_at
        }
      });
    } catch (error) {
      console.error('💥 Ошибка обновления чата:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при обновлении чата: ' + error.message
      });
    }
  },

  // 🔹 ДОБАВЛЕНИЕ УЧАСТНИКА
  addMember: async (req, res) => {
    try {
      const chatId = parseInt(req.params.id);
      const { userId } = req.body;
      const currentUserId = req.user.id;

      console.log('📨 DEBUG addMember:', { chatId, userId, currentUserId });

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      if (!userId) {
        return res.status(400).json({
          success: false,
          error: 'Не указан ID пользователя'
        });
      }

      // Проверяем права администратора
      const isAdmin = await ChatMember.isAdmin(chatId, currentUserId);
      if (!isAdmin) {
        console.log('❌ Нет прав администратора для добавления участника');
        return res.status(403).json({
          success: false,
          error: 'Требуются права администратора для добавления участников'
        });
      }

      // Проверяем, что пользователь не пытается добавить себя
      if (userId === currentUserId) {
        console.log('⚠️ Пользователь пытается добавить самого себя');
        return res.status(400).json({
          success: false,
          error: 'Нельзя добавить самого себя'
        });
      }

      // Проверяем, что пользователь существует
      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({
          success: false,
          error: `Пользователь с ID ${userId} не найден`
        });
      }

      // Проверяем, не является ли пользователь уже участником
      const isMember = await ChatMember.isMember(chatId, userId);
      if (isMember) {
        return res.status(400).json({
          success: false,
          error: 'Пользователь уже является участником чата'
        });
      }

      await ChatMember.addMember(chatId, userId, 'member');
      console.log('✅ Участник добавлен:', userId);

      res.json({
        success: true,
        message: 'Пользователь добавлен в чат'
      });
    } catch (error) {
      console.error('💥 Ошибка добавления участника:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при добавлении участника: ' + error.message
      });
    }
  },

  // 🔹 УДАЛЕНИЕ УЧАСТНИКА
  removeMember: async (req, res) => {
    try {
      const chatId = parseInt(req.params.id);
      const { userId } = req.body;
      const currentUserId = req.user.id;

      console.log('📨 DEBUG removeMember:', { chatId, userId, currentUserId });

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      if (!userId) {
        return res.status(400).json({
          success: false,
          error: 'Не указан ID пользователя'
        });
      }

      // Проверяем права администратора
      const isAdmin = await ChatMember.isAdmin(chatId, currentUserId);
      if (!isAdmin) {
        console.log('❌ Нет прав администратора для удаления участника');
        return res.status(403).json({
          success: false,
          error: 'Требуются права администратора для удаления участников'
        });
      }

      // Проверяем, что пользователь не пытается удалить себя
      if (userId === currentUserId) {
        console.log('⚠️ Пользователь пытается удалить самого себя');
        return res.status(400).json({
          success: false,
          error: 'Нельзя удалить самого себя. Используйте leaveChat для выхода из чата'
        });
      }

      // Проверяем, что удаляемый пользователь не является владельцем
      const userRole = await ChatMember.getUserRole(chatId, userId);
      if (userRole === 'owner') {
        return res.status(400).json({
          success: false,
          error: 'Нельзя удалить владельца чата'
        });
      }

      await ChatMember.removeMember(chatId, userId);
      console.log('✅ Участник удален:', userId);

      res.json({
        success: true,
        message: 'Пользователь удален из чата'
      });
    } catch (error) {
      console.error('💥 Ошибка удаления участника:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при удалении участника: ' + error.message
      });
    }
  },

  // 🔹 ВЫХОД ИЗ ЧАТА (для участников)
  leaveChat: async (req, res) => {
    try {
      const chatId = parseInt(req.params.id);
      const userId = req.user.id;

      console.log('📨 DEBUG leaveChat:', { chatId, userId });

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      // Проверяем, что пользователь участник чата
      const isMember = await ChatMember.isMember(chatId, userId);
      if (!isMember) {
        return res.status(400).json({
          success: false,
          error: 'Вы не являетесь участником этого чата'
        });
      }

      // Проверяем, не является ли пользователь владельцем
      const userRole = await ChatMember.getUserRole(chatId, userId);
      if (userRole === 'owner') {
        return res.status(400).json({
          success: false,
          error: 'Владелец не может покинуть чат. Передайте права другому участнику или удалите чат'
        });
      }

      await ChatMember.removeMember(chatId, userId);
      console.log('✅ Пользователь покинул чат:', userId);

      res.json({
        success: true,
        message: 'Вы покинули чат'
      });
    } catch (error) {
      console.error('💥 Ошибка выхода из чата:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при выходе из чата: ' + error.message
      });
    }
  },

  // 🔹 УДАЛЕНИЕ ЧАТА (только для владельца)
  deleteChat: async (req, res) => {
    try {
      const chatId = parseInt(req.params.id);
      const userId = req.user.id;

      console.log('📨 DEBUG deleteChat:', { chatId, userId });

      if (isNaN(chatId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID чата'
        });
      }

      // Проверяем, что пользователь является владельцем
      const userRole = await ChatMember.getUserRole(chatId, userId);
      if (userRole !== 'owner') {
        console.log('❌ Нет прав владельца для удаления чата:', { chatId, userId });
        return res.status(403).json({
          success: false,
          error: 'Только владелец может удалить чат'
        });
      }

      // Мягкое удаление чата
      await Chat.softDelete(chatId);
      
      // Удаляем всех участников (каскадно)
      console.log('✅ Чат удален:', chatId);

      res.json({
        success: true,
        message: 'Чат успешно удален'
      });
    } catch (error) {
      console.error('💥 Ошибка удаления чата:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при удалении чата: ' + error.message
      });
    }
  }
};
