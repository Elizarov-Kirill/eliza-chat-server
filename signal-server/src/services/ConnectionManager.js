const logger = require('../utils/logger');

class ConnectionManager {
  constructor() {
    this.connections = new Map(); // userId -> массив соединений
    this.userChats = new Map();   // userId -> Set(chatIds)
  }
  
  // Добавить соединение пользователя
  addConnection(userId, connection) {
    if (!this.connections.has(userId)) {
      this.connections.set(userId, []);
    }
    
    this.connections.get(userId).push(connection);
    logger.info(`➕ Добавлено соединение для пользователя ${userId}`);
    
    return this.getStats();
  }
  
  // Удалить соединение
  removeConnection(userId, connectionId = null) {
    if (!this.connections.has(userId)) return this.getStats();
    
    const userConnections = this.connections.get(userId);
    
    if (connectionId) {
      // Удаляем конкретное соединение
      const index = userConnections.findIndex(conn => conn.id === connectionId);
      if (index !== -1) {
        userConnections.splice(index, 1);
      }
    } else {
      // Удаляем все соединения пользователя
      this.connections.delete(userId);
      this.userChats.delete(userId);
    }
    
    // Если массив пуст, удаляем пользователя
    if (userConnections.length === 0) {
      this.connections.delete(userId);
      this.userChats.delete(userId);
    }
    
    logger.info(`➖ Удалено соединение для пользователя ${userId}`);
    return this.getStats();
  }
  
  // Получить соединения пользователя
  getUserConnections(userId) {
    return this.connections.get(userId) || [];
  }
  
  // Получить все соединения
  getAllConnections() {
    const allConnections = [];
    for (const connections of this.connections.values()) {
      allConnections.push(...connections);
    }
    return allConnections;
  }
  
  // Добавить чат пользователю
  addUserToChat(userId, chatId) {
    if (!this.userChats.has(userId)) {
      this.userChats.set(userId, new Set());
    }
    this.userChats.get(userId).add(chatId);
    logger.debug(`Пользователь ${userId} добавлен в чат ${chatId}`);
  }
  
  // Удалить чат у пользователя
  removeUserFromChat(userId, chatId) {
    if (this.userChats.has(userId)) {
      this.userChats.get(userId).delete(chatId);
    }
  }
  
  // Получить пользователей в чате
  getUsersInChat(chatId) {
    const users = [];
    for (const [userId, chatSet] of this.userChats) {
      if (chatSet.has(chatId)) {
        users.push(userId);
      }
    }
    return users;
  }
  
  // Отправить сообщение пользователю
  sendToUser(userId, message) {
    const userConnections = this.getUserConnections(userId);
    let sentCount = 0;
    
    for (const connection of userConnections) {
      if (connection.ws && connection.ws.readyState === 1) {
        connection.ws.send(JSON.stringify(message));
        sentCount++;
      }
    }
    
    return sentCount > 0;
  }
  
  // Рассылка сообщения в чат
  broadcastToChat(chatId, message, excludeUserId = null) {
    const usersInChat = this.getUsersInChat(chatId);
    let sentCount = 0;
    
    for (const userId of usersInChat) {
      if (userId !== excludeUserId) {
        const success = this.sendToUser(userId, message);
        if (success) sentCount++;
      }
    }
    
    logger.debug(`📤 Рассылка в чат ${chatId}: отправлено ${sentCount}/${usersInChat.length} пользователям`);
    return sentCount;
  }
  
  // Статистика
  getStats() {
    const totalUsers = this.connections.size;
    let totalConnections = 0;
    
    for (const connections of this.connections.values()) {
      totalConnections += connections.length;
    }
    
    return {
      totalConnections,
      totalUsers,
      timestamp: new Date().toISOString()
    };
  }
}

// Singleton
module.exports = new ConnectionManager();