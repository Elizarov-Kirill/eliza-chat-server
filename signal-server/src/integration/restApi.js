const axios = require('axios');
const logger = require('../utils/logger');

class RestApiIntegration {
  constructor() {
    this.baseURL = 'http://localhost:3001/api/v1';
  }
  
  // Метод для уведомления REST API о новых WebSocket событиях
  async notifyNewMessage(chatId, messageId, senderId) {
    try {
      await axios.post(`${this.baseURL}/chats/${chatId}/messages/${messageId}/notify`, {
        type: 'ws_delivered',
        timestamp: new Date().toISOString()
      });
      
      logger.debug(`Уведомление REST API о новом сообщении ${messageId}`);
    } catch (error) {
      logger.error(`Ошибка уведомления REST API: ${error.message}`);
    }
  }
  
  // Метод для получения информации о чате
  async getChatInfo(chatId, token) {
    try {
      const response = await axios.get(`${this.baseURL}/chats/${chatId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      return response.data;
    } catch (error) {
      logger.error(`Ошибка получения информации о чате ${chatId}: ${error.message}`);
      return null;
    }
  }
  
  // Метод для проверки членства в чате
  async checkChatMembership(chatId, userId, token) {
    try {
      const response = await axios.get(`${this.baseURL}/chats/${chatId}/members/${userId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      return response.data.success;
    } catch (error) {
      return false;
    }
  }
}

module.exports = new RestApiIntegration();