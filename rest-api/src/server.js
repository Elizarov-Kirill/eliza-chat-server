// rest-api/src/server.js
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const path = require('path');

// ======================
// 1. КОНФИГ ПЕРВЫМ (он загружает .env)
// ======================
const config = require('./config');

// ======================
// 2. ИНИЦИАЛИЗАЦИЯ TOKEN МОДЕЛИ ПЕРЕД ВСЕМИ МОДЕЛЯМИ
// ======================
const Token = require('../../shared/models/Token');
Token.setJwtSecret(config.jwt.secret);
console.log(`✅ [REST API] JWT секрет установлен для Token модели (${config.jwt.secret.length} символов)`);

// ======================
// 3. ОСТАЛЬНЫЕ ИМПОРТЫ
// ======================
const logger = require('./utils/logger');
const { errorHandler } = require('./middlewares/error.middleware');

// Импорт маршрутов
const routes = require('./routes');

// Импорт моделей для проверки соединения (после инициализации Token)
const { checkDatabaseConnection, closeDatabaseConnections } = require('../../shared/models');

const app = express();

// ======================
// MIDDLEWARE
// ======================

// Безопасность
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", config.restApi.domain]
    }
  },
  crossOriginEmbedderPolicy: false
}));

// CORS - разрешаем доступ с IP сервера и локальной разработки
app.use(cors({
  origin: (origin, callback) => {
    // Разрешаем запросы без origin (curl, Postman, server-to-server)
    if (!origin) {
      return callback(null, true);
    }
    
    // Получаем список разрешенных origins из конфига
    const allowedOrigins = config.restApi.getAllowedOrigins 
      ? config.restApi.getAllowedOrigins() 
      : [
          'http://195.133.145.249:5173',
          'http://localhost:5173',
          'http://localhost:3000',
          'http://127.0.0.1:5173',
          'http://127.0.0.1:3000'
        ];
    
    // Логируем запрос для отладки
    if (config.env === 'development') {
      console.log('CORS запрос с origin:', origin);
      console.log('Разрешенные origins:', allowedOrigins);
    }
    
    // Проверяем совпадение
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    
    // Проверяем поддомены или wildcard
    for (const allowedOrigin of allowedOrigins) {
      if (origin === allowedOrigin || allowedOrigin === '*') {
        return callback(null, true);
      }
      
      // Проверяем частичное совпадение (для поддоменов)
      if (allowedOrigin.includes('*') && origin.startsWith(allowedOrigin.replace('*', ''))) {
        return callback(null, true);
      }
    }
    
    // Если origin не разрешен
    if (config.env === 'development') {
      console.warn('⚠️ CORS заблокирован для origin:', origin);
    }
    
    const error = new Error(`Origin ${origin} not allowed by CORS`);
    error.status = 403;
    callback(error);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-API-Key'],
  exposedHeaders: ['Content-Range', 'X-Content-Range', 'X-Total-Count'],
  maxAge: 600 // 10 минут кеширования preflight запросов
}));

// Компрессия
app.use(compression());

// Парсинг JSON и URL-encoded
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 минут
  max: 100, // 100 запросов с одного IP
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  message: {
    success: false,
    error: 'Слишком много запросов. Пожалуйста, попробуйте позже.'
  }
});
app.use(config.restApi.apiPrefix, limiter);

// Статические файлы
app.use('/uploads', express.static(path.join(__dirname, '../../uploads')));
app.use('/public', express.static(path.join(__dirname, '../public')));

// Логирование запросов
app.use((req, res, next) => {
  const start = Date.now();
  const { method, url, ip, headers } = req;
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    const { statusCode } = res;
    
    logger.http(`${method} ${url} ${statusCode} ${duration}ms - ${ip}`);
    
    // Дополнительная информация для отладки CORS
    if (config.env === 'development' && headers.origin) {
      console.log(`CORS: ${headers.origin} → ${statusCode} (${duration}ms)`);
    }
  });
  
  next();
});

// ======================
// HEALTH CHECKS
// ======================

app.get('/health', async (req, res) => {
  try {
    // Проверка подключения к БД
    const dbStatus = await checkDatabaseConnection();
    
    res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      service: 'Eliza Chat REST API',
      version: '1.0.0',
      environment: config.env,
      server_ip: '195.133.145.249',
      server_host: config.restApi.host,
      server_port: config.restApi.port,
      uptime: process.uptime(),
      database: dbStatus.connected ? 'connected' : 'disconnected',
      database_message: dbStatus.message || 'Unknown'
    });
  } catch (error) {
    logger.error('Health check failed:', error);
    res.status(500).json({
      success: false,
      error: 'Service unhealthy',
      details: error.message
    });
  }
});

app.get('/ready', async (req, res) => {
  try {
    const dbStatus = await checkDatabaseConnection();
    
    if (!dbStatus.connected) {
      return res.status(503).json({
        success: false,
        error: 'Database not ready',
        details: dbStatus.error || dbStatus.message
      });
    }
    
    res.status(200).json({
      success: true,
      ready: true,
      timestamp: new Date().toISOString(),
      server_info: {
        host: config.restApi.host,
        port: config.restApi.port,
        api_prefix: config.restApi.apiPrefix,
        cors_origin: config.restApi.corsOrigin
      }
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      error: 'Service not ready',
      details: error.message
    });
  }
});

// Простой endpoint для проверки CORS
app.get('/cors-test', (req, res) => {
  res.json({
    success: true,
    message: 'CORS test successful',
    timestamp: new Date().toISOString(),
    allowed_origins: config.restApi.getAllowedOrigins ? config.restApi.getAllowedOrigins() : ['http://195.133.145.249:5173', 'http://localhost:5173'],
    your_origin: req.headers.origin || 'No origin header'
  });
});

// ======================
// API ROUTES
// ======================

app.use(config.restApi.apiPrefix, routes);

// ======================
// ERROR HANDLING
// ======================

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found',
    path: req.path,
    method: req.method,
    timestamp: new Date().toISOString()
  });
});

// Global error handler
app.use(errorHandler);

// ======================
// SERVER STARTUP
// ======================

const startServer = async () => {
  try {
    // Выводим информацию о конфигурации
    console.log('='.repeat(60));
    console.log('🚀 Запуск Eliza Chat REST API');
    console.log('='.repeat(60));
    console.log('📋 Конфигурация:');
    console.log(`   Режим: ${config.env}`);
    console.log(`   Хост: ${config.restApi.host}`);
    console.log(`   Порт: ${config.restApi.port}`);
    console.log(`   API Префикс: ${config.restApi.apiPrefix}`);
    console.log(`   Домен: ${config.restApi.domain}`);
    console.log(`   CORS Origins: ${JSON.stringify(config.restApi.getAllowedOrigins ? config.restApi.getAllowedOrigins() : config.restApi.corsOrigin)}`);
    console.log(`   PostgreSQL: ${config.database.host}:${config.database.port}/${config.database.name}`);
    console.log('='.repeat(60));
    
    // Проверка подключения к БД перед запуском
    logger.info('🔍 Проверка подключения к базе данных...');
    const dbStatus = await checkDatabaseConnection();
    
    if (!dbStatus.connected) {
      logger.error('❌ Не удалось подключиться к базе данных:', dbStatus.error || dbStatus.message);
      console.error('❌ Ошибка подключения к БД:', dbStatus);
      process.exit(1);
    }
    
    logger.info('✅ База данных подключена успешно');
    console.log('✅ База данных подключена успешно');
    
    // Запуск сервера
    const server = app.listen(config.restApi.port, config.restApi.host, () => {
      const actualPort = server.address().port;
      const actualAddress = server.address().address;
      
      logger.info(`🚀 REST API сервер запущен`);
      logger.info(`   📍 Host: ${actualAddress}`);
      logger.info(`   🔌 Port: ${actualPort}`);
      logger.info(`   🌐 Environment: ${config.env}`);
      logger.info(`   📡 API Base: http://${actualAddress === '::' ? 'localhost' : actualAddress}:${actualPort}${config.restApi.apiPrefix}`);
      logger.info(`   🌐 Внешний доступ: http://195.133.145.249:${actualPort}${config.restApi.apiPrefix}`);
      logger.info(`   🩺 Health: http://195.133.145.249:${actualPort}/health`);
      logger.info(`   🧪 CORS Test: http://195.133.145.249:${actualPort}/cors-test`);
      
      console.log('\n' + '='.repeat(60));
      console.log('✅ Сервер успешно запущен!');
      console.log('='.repeat(60));
      console.log('🔗 Основные эндпоинты:');
      console.log(`   📍 Локально: http://localhost:${actualPort}${config.restApi.apiPrefix}`);
      console.log(`   🌐 Внешний: http://195.133.145.249:${actualPort}${config.restApi.apiPrefix}`);
      console.log(`   🩺 Health Check: http://195.133.145.249:${actualPort}/health`);
      console.log(`   🧪 CORS Test: http://195.133.145.249:${actualPort}/cors-test`);
      console.log('='.repeat(60));
      console.log('📝 Для остановки сервера нажмите Ctrl+C');
      console.log('='.repeat(60) + '\n');
    });
    
    // Обработка ошибок сервера
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        logger.error(`❌ Порт ${config.restApi.port} уже используется`);
        console.error(`❌ Ошибка: Порт ${config.restApi.port} уже занят`);
        process.exit(1);
      } else {
        logger.error('❌ Ошибка сервера:', error);
        console.error('❌ Ошибка сервера:', error);
        process.exit(1);
      }
    });
    
    // Graceful shutdown
    const shutdown = async (signal) => {
      logger.info(`🛑 Получен сигнал ${signal}. Завершение работы...`);
      console.log(`\n🛑 Получен сигнал ${signal}. Завершение работы...`);
      
      server.close(async () => {
        logger.info('✅ HTTP сервер закрыт');
        console.log('✅ HTTP сервер закрыт');
        
        // Закрываем подключения к БД
        try {
          await closeDatabaseConnections();
          logger.info('✅ Соединения с БД закрыты');
          console.log('✅ Соединения с БД закрыты');
        } catch (error) {
          logger.error('❌ Ошибка закрытия соединений с БД:', error);
          console.error('❌ Ошибка закрытия соединений с БД:', error);
        }
        
        logger.info('👋 Graceful shutdown завершен');
        console.log('👋 Graceful shutdown завершен');
        process.exit(0);
      });
      
      // Force shutdown после 10 секунд
      setTimeout(() => {
        logger.error('⚠️ Принудительное завершение работы');
        console.error('⚠️ Принудительное завершение работы');
        process.exit(1);
      }, 10000);
    };
    
    // Обработка сигналов завершения
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    
    // Обработка необработанных исключений
    process.on('uncaughtException', (error) => {
      logger.error('💥 Необработанное исключение:', error);
      console.error('💥 Необработанное исключение:', error);
      shutdown('uncaughtException');
    });
    
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('💥 Необработанный rejection:', reason);
      console.error('💥 Необработанный rejection:', reason);
      shutdown('unhandledRejection');
    });
    
  } catch (error) {
    logger.error('❌ Ошибка запуска сервера:', error);
    console.error('❌ Ошибка запуска сервера:', error);
    process.exit(1);
  }
};

// Запуск сервера
if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };