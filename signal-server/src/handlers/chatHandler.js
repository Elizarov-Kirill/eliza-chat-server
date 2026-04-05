const ConnectionManager = require('../services/ConnectionManager');
const Message = require('../../../shared/models/Message');
const logger = require('../utils/logger');

class ChatHandler {
  async broadcastNewMessage(messageData) {
    const { chatId, messageId, senderId } = messageData;
    
    // Получаем подписчиков чата
    const subscribers = ConnectionManager.getChatSubscribers(chatId);
    
    // Отправляем уведомление всем подписчикам, кроме отправителя
    subscribers.forEach(connection => {
      if (connection.user.id !== senderId) {
        connection.send({
          type: 'new_message',
          chatId,
          messageId,
          timestamp: new Date().toISOString()
        });
      }
    });
    
    if (subscribers.length > 0) {
      logger.info(`Новое сообщение в чате ${chatId}, уведомлено ${subscribers.length} пользователей`);
    }
  }
  
  async broadcastMessageUpdate(chatId, messageId, updates) {
    const subscribers = ConnectionManager.getChatSubscribers(chatId);
    
    subscribers.forEach(connection => {
      connection.send({
        type: 'message_updated',
        chatId,
        messageId,
        updates,
        timestamp: new Date().toISOString()
      });
    });
  }
  
  async broadcastMessageDelete(chatId, messageId) {
    const subscribers = ConnectionManager.getChatSubscribers(chatId);
    
    subscribers.forEach(connection => {
      connection.send({
        type: 'message_deleted',
        chatId,
        messageId,
        timestamp: new Date().toISOString()
      });
    });
  }
  
  async broadcastChatUpdate(chatId, updates) {
    const subscribers = ConnectionManager.getChatSubscribers(chatId);
    
    subscribers.forEach(connection => {
      connection.send({
        type: 'chat_updated',
        chatId,
        updates,
        timestamp: new Date().toISOString()
      });
    });
  }
  
  async broadcastMemberAdded(chatId, userId, addedBy) {
    const subscribers = ConnectionManager.getChatSubscribers(chatId);
    
    subscribers.forEach(connection => {
      connection.send({
        type: 'member_added',
        chatId,
        userId,
        addedBy,
        timestamp: new Date().toISOString()
      });
    });
    
    // Уведомляем нового участника, если он онлайн
    ConnectionManager.sendToUser(userId, {
      type: 'added_to_chat',
      chatId,
      addedBy,
      timestamp: new Date().toISOString()
    });
  }
  
  async broadcastMemberRemoved(chatId, userId, removedBy) {
    const subscribers = ConnectionManager.getChatSubscribers(chatId);
    
    subscribers.forEach(connection => {
      connection.send({
        type: 'member_removed',
        chatId,
        userId,
        removedBy,
        timestamp: new Date().toISOString()
      });
    });
    
    // Уведомляем удаленного участника
    ConnectionManager.sendToUser(userId, {
      type: 'removed_from_chat',
      chatId,
      removedBy,
      timestamp: new Date().toISOString()
    });
  }
}

module.exports = new ChatHandler();