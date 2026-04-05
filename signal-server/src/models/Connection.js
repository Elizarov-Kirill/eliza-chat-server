class Connection {
  constructor(ws, user, token) {
    this.id = ws._socket._handle.fd || Date.now().toString();
    this.ws = ws;
    this.user = user;
    this.token = token;
    this.authenticatedAt = new Date();
    this.lastHeartbeat = new Date();
    this.subscribedChats = new Set();
    this.status = 'online';
    
    // Устанавливаем обработчики
    this.setupHeartbeat();
  }
  
  setupHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      const now = new Date();
      const diff = now - this.lastHeartbeat;
      
      if (diff > 60000) { // 1 минута без heartbeat
        this.close('heartbeat_timeout');
      } else {
        this.send({ type: 'ping' });
      }
    }, 30000); // Каждые 30 секунд
  }
  
  updateHeartbeat() {
    this.lastHeartbeat = new Date();
  }
  
  subscribeToChat(chatId) {
    this.subscribedChats.add(chatId);
  }
  
  unsubscribeFromChat(chatId) {
    this.subscribedChats.delete(chatId);
  }
  
  isSubscribedTo(chatId) {
    return this.subscribedChats.has(chatId);
  }
  
  send(data) {
    if (this.ws.readyState === 1) { // OPEN
      this.ws.send(JSON.stringify(data));
    }
  }
  
  close(reason = 'normal') {
    clearInterval(this.heartbeatInterval);
    this.ws.close(1000, reason);
  }
  
  toJSON() {
    return {
      id: this.id,
      userId: this.user.id,
      username: this.user.username,
      status: this.status,
      authenticatedAt: this.authenticatedAt,
      lastHeartbeat: this.lastHeartbeat,
      subscribedChats: Array.from(this.subscribedChats)
    };
  }
}

module.exports = Connection;