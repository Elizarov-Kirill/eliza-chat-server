const path = require('path');

// ✅ Загружаем ОБЩИЙ .env из корня проекта
require('dotenv').config({ 
  path: path.resolve(__dirname, '../../.env') 
});

console.log('🔧 Signal Server Config:');
console.log('   JWT_SECRET:', process.env.JWT_SECRET ? '✓ Установлен' : '✗ НЕТ!');

const config = {
  port: process.env.SIGNAL_SERVER_PORT || 3000,
  host: process.env.SIGNAL_SERVER_HOST || '0.0.0.0',
  
  // JWT
  jwtSecret: process.env.JWT_SECRET,
  
  // WebSocket settings
  websocketPath: process.env.WEBSOCKET_PATH || '/',
  pingInterval: parseInt(process.env.WEBSOCKET_PING_INTERVAL) || 25000,
  pingTimeout: parseInt(process.env.WEBSOCKET_PING_TIMEOUT) || 5000,
  heartbeatTimeout: 30000,
  
  // Connection limits
  maxConnectionsPerUser: 3,
  maxMessageSize: 1024 * 1024, // 1MB
  
  // REST API
  restApiUrl: process.env.DOMAIN || 'http://localhost:3001',
  
  // Logging
  logLevel: process.env.LOG_LEVEL || 'info'
};

// Проверка критических настроек
if (!config.jwtSecret) {
  console.error('❌ КРИТИЧЕСКАЯ ОШИБКА: JWT_SECRET не установлен!');
  process.exit(1);
}

module.exports = config;