const { Message, Chat, ChatMember } = require('../../../shared/models');
const ConnectionManager = require('../services/ConnectionManager');
const logger = require('../utils/logger');

class MessageHandler {
  constructor() {
    this.connectionManager = ConnectionManager;
  }

  // ====================== ОСНОВНОЙ МЕТОД ======================
  async handleMessage(user, connection, message) {
    logger.debug(`📨 Входящее сообщение от ${user.email}:`, message);
    
    switch (message.type) {
      case 'ping':
        await this.handlePing(user, connection, message);
        break;
      case 'send_message':
        await this.handleSendMessage(user, connection, message);
        break;
      case 'typing':
        await this.handleTyping(user, connection, message);
        break;
      case 'read_receipt':
        await this.handleReadReceipt(user, connection, message);
        break;
      case 'subscribe_chat':
        await this.handleSubscribeChat(user, connection, message);
        break;
      case 'unsubscribe_chat':
        await this.handleUnsubscribeChat(user, connection, message);
        break;
      default:
        logger.warn(`⚠️ Неизвестный тип сообщения от ${user.email}: ${message.type}`);
        this.sendError(connection.ws, 'UNKNOWN_MESSAGE_TYPE', 'Unknown message type');
    }
  }

  // ====================== PING ======================
  async handlePing(user, connection, message) {
    logger.debug(`🏓 Ping от ${user.email}`);
    connection.ws.send(JSON.stringify({
      type: 'pong',
      timestamp: new Date().toISOString(),
      serverTime: Date.now()
    }));
  }

  // ====================== ОТПРАВКА СООБЩЕНИЯ ======================
  async handleSendMessage(user, connection, messageData) {
    const { chatId, content, replyTo, messageType = 'text' } = messageData;

    logger.info(`📨 ${user.email} отправляет сообщение в чат ${chatId}`);

    try {
      // 1. Проверяем доступ к чату
      const isMember = await ChatMember.isMember(chatId, user.id);
      if (!isMember) {
        throw new Error('Пользователь не является участником чата');
      }

      // 2. Используем правильный метод sendMessage
      const newMessage = await Message.sendMessage(
        chatId,           // chat_id
        user.id,          // sender_id
        content,          // content
        messageType,      // message_type
        replyTo,          // reply_to_id
        {}                // metadata (пустой объект)
      );

      if (!newMessage) {
        throw new Error('Не удалось создать сообщение');
      }

      logger.info(`✅ Сообщение создано: ID ${newMessage.id}`);

      // 3. Получаем участников чата
      const members = await ChatMember.getChatMembers(chatId);

      // 4. Рассылаем сообщение всем подключенным участникам
      const broadcastPromises = members.map(async (member) => {
        if (member.user_id === user.id) return;

        this.connectionManager.sendToUser(member.user_id, {
          type: 'new_message',
          message: newMessage,
          chatId: chatId,
          senderId: user.id,
          senderEmail: user.email,
          timestamp: new Date().toISOString()
        });
      });

      await Promise.all(broadcastPromises);

      // 5. Отправляем подтверждение отправителю
      connection.ws.send(JSON.stringify({
        type: 'message_sent',
        messageId: newMessage.id,
        chatId: chatId,
        timestamp: new Date().toISOString()
      }));

      logger.info(`📤 Сообщение рассылается ${members.length - 1} участникам чата ${chatId}`);

    } catch (error) {
      logger.error(`❌ Ошибка отправки сообщения от ${user.email}: ${error.message}`);
      this.sendError(connection.ws, 'SEND_MESSAGE_FAILED', error.message);
    }
  }

  // ====================== TYPING ======================
  async handleTyping(user, connection, messageData) {
    const { chatId, isTyping } = messageData;

    try {
      const isMember = await ChatMember.isMember(chatId, user.id);
      if (!isMember) {
        this.sendError(connection.ws, 'NOT_CHAT_MEMBER', 'Not a member of this chat');
        return;
      }

      const members = await ChatMember.getChatMembers(chatId);

      members.forEach(member => {
        if (member.user_id !== user.id) {
          this.connectionManager.sendToUser(member.user_id, {
            type: 'user_typing',
            chatId: chatId,
            userId: user.id,
            userEmail: user.email,
            isTyping: isTyping,
            timestamp: new Date().toISOString()
          });
        }
      });

      logger.debug(`⌨️ ${user.email} ${isTyping ? 'печатает' : 'остановился'} в чате ${chatId}`);

    } catch (error) {
      logger.error(`❌ Ошибка обработки typing от ${user.email}: ${error.message}`);
    }
  }

  // ====================== READ RECEIPT ======================
  async handleReadReceipt(user, connection, messageData) {
    const { chatId, messageIds } = messageData;

    try {
      await Message.markMessagesAsRead(chatId, user.id, messageIds);
      await ChatMember.resetUnreadCount(chatId, user.id);

      connection.ws.send(JSON.stringify({
        type: 'read_receipt_ack',
        chatId: chatId,
        messageIds: messageIds,
        timestamp: new Date().toISOString()
      }));

      logger.debug(`👁️ ${user.email} прочитал сообщения в чате ${chatId}`);

    } catch (error) {
      logger.error(`❌ Ошибка обработки read_receipt от ${user.email}: ${error.message}`);
    }
  }

  // ====================== SUBSCRIBE ======================
  async handleSubscribeChat(user, connection, messageData) {
    const { chatId } = messageData;

    try {
      const isMember = await ChatMember.isMember(chatId, user.id);
      if (!isMember) {
        this.sendError(connection.ws, 'NOT_CHAT_MEMBER', 'Not a member of this chat');
        return;
      }

      connection.subscribedChats.add(chatId);

      connection.ws.send(JSON.stringify({
        type: 'chat_subscribed',
        chatId: chatId,
        timestamp: new Date().toISOString()
      }));

      logger.info(`➕ ${user.email} подписался на чат ${chatId}`);

    } catch (error) {
      logger.error(`❌ Ошибка подписки на чат от ${user.email}: ${error.message}`);
    }
  }

  // ====================== UNSUBSCRIBE ======================
  async handleUnsubscribeChat(user, connection, messageData) {
    const { chatId } = messageData;

    connection.subscribedChats.delete(chatId);

    connection.ws.send(JSON.stringify({
      type: 'chat_unsubscribed',
      chatId: chatId,
      timestamp: new Date().toISOString()
    }));

    logger.info(`➖ ${user.email} отписался от чата ${chatId}`);
  }

  // ====================== ОТПРАВКА ОШИБКИ ======================
  sendError(ws, code, message) {
    if (ws?.readyState === 1) {
      ws.send(JSON.stringify({
        type: 'error',
        code: code,
        message: message,
        timestamp: new Date().toISOString()
      }));
    }
  }
}

module.exports = new MessageHandler();
