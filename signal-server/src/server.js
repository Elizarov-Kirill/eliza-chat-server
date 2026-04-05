const WebSocket = require('ws');
const path = require('path');

// ======================
// 1. ЗАГРУЗКА .env ПЕРВОЙ
// ======================
require('dotenv').config({
  path: path.resolve(__dirname, '../../.env')
});

console.log('🔧 Signal Server: Проверка конфигурации');
console.log('   JWT_SECRET:', process.env.JWT_SECRET ? '✓ Установлен' : '✗ НЕТ!');
console.log('   PORT:', process.env.SIGNAL_SERVER_PORT || 3000);

// ======================
// 2. ЗАГРУЗКА КОНФИГА
// ======================
const config = require('./config');

// ======================
// 3. ИНИЦИАЛИЗАЦИЯ БАЗЫ ДАННЫХ
// ======================
const database = require('../../shared/config/database');
console.log('🔄 Инициализация подключения к PostgreSQL...');

// ======================
// 4. ИМПОРТ МОДЕЛЕЙ (после загрузки .env и config)
// ======================
const { User, Chat, ChatMember, Message } = require('../../shared/models');
const Token = require('../../shared/models/Token'); // Только один импорт Token!

// ======================
// 5. УСТАНОВКА JWT_SECRET для Token модели
// ======================
Token.setJwtSecret(config.jwtSecret);
console.log('✅ JWT_SECRET установлен для Token модели (статически)');

// Проверяем что секрет установлен
try {
  const testInstance = new Token();
  const secret = testInstance.getJwtSecret();
  console.log('✅ Проверка: экземпляр Token видит секрет');
} catch (e) {
  console.error('❌ Ошибка: экземпляр Token не видит секрет!', e.message);
  process.exit(1);
}

// ======================
// 6. ОСТАЛЬНЫЕ ИМПОРТЫ
// ======================
const { authenticateWebSocket } = require('./middleware/auth');
const ConnectionManager = require('./services/ConnectionManager');
const MessageHandler = require('./handlers/messageHandler');
const PresenceHandler = require('./handlers/presenceHandler');
const logger = require('./utils/logger');

// ======================
// 7. ЗАПУСК СЕРВЕРА
// ======================

// Основной WebSocket сервер
class WSServer {
  constructor() {
    console.log('🔧 Создание WebSocket сервера...');

    this.wss = new WebSocket.Server({
      port: config.port,
      host: config.host
    });

    this.connectionManager = ConnectionManager;
    this.messageHandler = MessageHandler;
    this.presenceHandler = PresenceHandler;

    this.setupEventHandlers();
    this.startHeartbeat();

    logger.info(`🚀 Signal Server запущен на ${config.host}:${config.port}`);
    logger.info(`📡 WebSocket endpoint: ws://${config.host}:${config.port}`);
  }

  setupEventHandlers() {
    this.wss.on('connection', this.handleConnection.bind(this));
    this.wss.on('error', this.handleError.bind(this));
    this.wss.on('listening', () => {
      logger.info(`✅ Сервер слушает подключения`);
    });
  }

  async handleConnection(ws, req) {
    const connectionId = `${req.socket.remoteAddress}:${Date.now()}`;

    logger.info(`🔌 Новое подключение [${connectionId}]`);
    logger.debug(`   URL: ${req.url}`);
    logger.debug(`   IP: ${req.socket.remoteAddress}`);

    try {
      // 1. Аутентификация
      const authResult = await authenticateWebSocket(ws, req);

      if (!authResult.success) {
        logger.warn(`❌ Аутентификация не удалась [${connectionId}]: ${authResult.error}`);
        ws.close(1008, authResult.error);
        return;
      }

      const { user, token } = authResult;
      logger.info(`✅ Аутентификация успешна: ${user.email} [${connectionId}]`);

      // 2. Получаем чаты пользователя
      let userChats = [];
      try {
        userChats = await Chat.getUserChats(user.id, {
          withMembers: true,
          perPage: 100
        });
        logger.debug(`   У пользователя ${userChats.length} чатов`);
      } catch (error) {
        logger.error(`   Ошибка получения чатов: ${error.message}`);
      }

      // 3. Создаем объект соединения
      const connection = {
        id: connectionId,
        ws,
        user,
        token,
        ip: req.socket.remoteAddress,
        connectedAt: new Date(),
        lastHeartbeat: Date.now(),
        subscribedChats: new Set(userChats.map(chat => chat.id))
      };

      // 4. Добавляем в менеджер соединений
      this.connectionManager.addConnection(user.id, connection);

      // 5. Обновляем статус пользователя как онлайн
      await this.presenceHandler.handleUserOnline(user.id, connection);

      // 6. Отправляем приветственное сообщение
      this.sendWelcomeMessage(connection, userChats);

      // 7. Настраиваем обработчики сообщений
      this.setupMessageHandlers(connection);

      logger.info(`👤 Пользователь ${user.email} подключен [${connectionId}]`);

    } catch (error) {
      logger.error(`💥 Ошибка обработки подключения [${connectionId}]: ${error.message}`);
      ws.close(1011, 'Internal server error');
    }
  }

  sendWelcomeMessage(connection, userChats) {
    const { ws, user } = connection;

    const welcomeMessage = {
      type: 'welcome',
      message: 'Connected to Eliza Chat Signal Server',
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.displayName
      },
      serverInfo: {
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        connectionId: connection.id
      },
      chats: userChats.map(chat => ({
        id: chat.id,
        name: chat.name,
        type: chat.type,
        unreadCount: chat.unread_count || 0,
        lastMessageAt: chat.last_message_at
      }))
    };

    ws.send(JSON.stringify(welcomeMessage));
    logger.debug(`📤 Отправлено welcome сообщение для ${user.email}`);
  }

  setupMessageHandlers(connection) {
    const { ws, user } = connection;

    ws.on('message', async (data) => {
      try {
        const message = JSON.parse(data.toString());
        logger.debug(`📨 Входящее сообщение от ${user.email}: ${message.type}`);

        // Обновляем heartbeat
        connection.lastHeartbeat = Date.now();

        // Обрабатываем сообщение
        await this.messageHandler.handleMessage(user, connection, message);

      } catch (error) {
        logger.error(`❌ Ошибка обработки сообщения от ${user.email}: ${error.message}`);
        this.sendError(ws, 'INVALID_MESSAGE', 'Invalid message format');
      }
    });

    ws.on('close', async (code, reason) => {
      logger.info(`🔴 Соединение закрыто: ${user.email} (код: ${code}, причина: ${reason})`);

      // Удаляем соединение из менеджера
      this.connectionManager.removeConnection(user.id);

      // Проверяем, остались ли другие соединения у пользователя
      const remainingConnections = this.connectionManager.getUserConnections(user.id);

      if (remainingConnections.length === 0) {
        // Пользователь полностью отключился
        await this.presenceHandler.handleUserOffline(user.id);
      }
    });

    ws.on('error', (error) => {
      logger.error(`💥 WebSocket ошибка для ${user.email}: ${error.message}`);
    });

    // Ping-pong для поддержания соединения
    ws.on('pong', () => {
      connection.lastHeartbeat = Date.now();
    });
  }

  startHeartbeat() {
    setInterval(() => {
      const now = Date.now();
      const timeout = config.heartbeatTimeout || 30000;

      this.connectionManager.getAllConnections().forEach(connection => {
        if (now - connection.lastHeartbeat > timeout) {
          logger.warn(`💔 Соединение не отвечает: ${connection.user.email}`);
          if (connection.ws.readyState === 1) {
            connection.ws.terminate();
          }
        }
      });
    }, 10000);
  }

  sendError(ws, code, message) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify({
        type: 'error',
        code,
        message,
        timestamp: new Date().toISOString()
      }));
    }
  }

  handleError(error) {
    logger.error(`💥 Ошибка WebSocket сервера: ${error.message}`);
  }

  getStats() {
    return {
      ...this.connectionManager.getStats(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      timestamp: new Date().toISOString()
    };
  }
}

// Глобальная переменная для хранения экземпляра сервера
let serverInstance = null;

// Функция для получения или создания сервера
function createServer() {
  if (!serverInstance) {
    serverInstance = new WSServer();
  }
  return serverInstance;
}

// Автоматически создаем сервер при импорте
serverInstance = new WSServer();

// Запуск сервера (при прямом выполнении файла)
if (require.main === module) {
  // Периодическая статистика
  setInterval(() => {
    const stats = serverInstance.getStats();
    logger.info(`📊 Статистика: ${stats.totalConnections} соединений, ${stats.totalUsers} пользователей онлайн`);
  }, 60000);

  // Graceful shutdown
  process.on('SIGINT', () => {
    logger.info('🛑 Получен SIGINT. Завершение работы...');

    // Уведомляем всех клиентов
    serverInstance.wss.clients.forEach(client => {
      if (client.readyState === 1) {
        client.send(JSON.stringify({
          type: 'server_shutdown',
          message: 'Server is shutting down',
          timestamp: new Date().toISOString()
        }));
      }
    });

    setTimeout(() => {
      serverInstance.wss.close(() => {
        logger.info('✅ Signal Server остановлен');
        // Закрываем пул БД
        database.close().then(() => {
          process.exit(0);
        });
      });
    }, 1000);
  });

  process.on('SIGTERM', () => {
    logger.info('🛑 Получен SIGTERM. Завершение работы...');
    serverInstance.wss.close(() => {
      logger.info('✅ Signal Server остановлен');
      database.close().then(() => {
        process.exit(0);
      });
    });
  });
} else {
  // При импорте модуля - автоматически запускаем статистику
  setInterval(() => {
    const stats = serverInstance.getStats();
    logger.info(`📊 Статистика: ${stats.totalConnections} соединений, ${stats.totalUsers} пользователей онлайн`);
  }, 60000);
}

// Экспортируем класс и экземпляр
module.exports = {
  WSServer,
  createServer,
  server: serverInstance,
  database // Экспортируем для доступа к БД
};
