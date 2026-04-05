// rest-api/src/config/index.js
const path = require('path');
const fs = require('fs');

// ======================
// 1. ЗАГРУЗКА .env - САМОЕ ГЛАВНОЕ!
// ======================
const envPath = path.resolve(__dirname, '../../../.env');
console.log(`📁 [REST API] Загружаем .env файл из: ${envPath}`);

if (!fs.existsSync(envPath)) {
  console.error(`❌ [REST API] Файл .env не найден по пути: ${envPath}`);
  console.error('   Создайте файл: cp .env.example .env');
  console.error('   Или проверьте путь к проекту');
  process.exit(1);
}

// Загружаем .env файл
require('dotenv').config({ path: envPath });
console.log('✅ [REST API] .env файл успешно загружен');

// ======================
// 2. КОНФИГУРАЦИЯ
// ======================
const config = {
  // Общие настройки
  env: process.env.NODE_ENV || 'development',
  logLevel: process.env.LOG_LEVEL || 'debug',
  
  // REST API сервер
  restApi: {
    host: process.env.REST_API_HOST || '0.0.0.0',
    port: parseInt(process.env.REST_API_PORT) || 3001,
    domain: process.env.DOMAIN || 'http://localhost:3001',
    apiPrefix: process.env.API_PREFIX || '/api/v1',
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    
    getAllowedOrigins: () => {
      const origins = process.env.CORS_ORIGIN 
        ? process.env.CORS_ORIGIN.split(',') 
        : ['http://localhost:5173'];
      return origins;
    }
  },
  
  // База данных PostgreSQL
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    name: process.env.DB_NAME || 'eliza_db',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'edcrfv',
    poolMax: parseInt(process.env.DB_POOL_MAX) || 20
  },
  
  // JWT аутентификация - КРИТИЧЕСКИ ВАЖНО!
  jwt: {
    // ✅ ЕДИНЫЙ СЕКРЕТ для ВСЕХ серверов (берем ТОЛЬКО из process.env)
    secret: process.env.JWT_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d'
  },
  
  // Redis
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || '',
    dbCache: parseInt(process.env.REDIS_DB_CACHE) || 0,
    dbPubSub: parseInt(process.env.REDIS_DB_PUBSUB) || 1
  },
  
  // Signal Server (WebSocket)
  signalServer: {
    host: process.env.SIGNAL_SERVER_HOST || '0.0.0.0',
    port: parseInt(process.env.SIGNAL_SERVER_PORT) || 3000,
    path: process.env.WEBSOCKET_PATH || '/ws'
  }
};

// ======================
// 3. ВАЛИДАЦИЯ КРИТИЧЕСКИХ ПЕРЕМЕННЫХ
// ======================
console.log('🔍 [REST API] Проверка критических переменных среды:');

const requiredEnvVars = [
  { 
    name: 'JWT_SECRET', 
    value: process.env.JWT_SECRET,
    minLength: 32
  },
  { 
    name: 'DB_NAME', 
    value: process.env.DB_NAME,
    minLength: 1
  },
  { 
    name: 'DB_USER', 
    value: process.env.DB_USER,
    minLength: 1
  }
];

let hasErrors = false;

requiredEnvVars.forEach(({ name, value, minLength }) => {
  if (!value || value.length < minLength) {
    console.error(`   ❌ ${name}: НЕ УСТАНОВЛЕН или слишком короткий`);
    console.error(`      Текущая длина: ${value ? value.length : 0}, минимально: ${minLength}`);
    hasErrors = true;
  } else {
    // Для JWT_SECRET показываем только начало, для других - полное значение
    const displayValue = name === 'JWT_SECRET' 
      ? `${value.substring(0, 8)}... (${value.length} символов)` 
      : value;
    console.log(`   ✅ ${name}: ${displayValue}`);
  }
});

if (hasErrors) {
  console.error('\n❌ [REST API] КРИТИЧЕСКАЯ ОШИБКА: Конфигурация невалидна!');
  console.error('   Проверьте .env файл в корне проекта (/root/eliza-chat-server/.env)');
  console.error('   Обязательные переменные:');
  console.error('   - JWT_SECRET=ваш_очень_секретный_ключ_минимум_32_символа');
  console.error('   - DB_NAME=eliza_db');
  console.error('   - DB_USER=postgres');
  console.error('\n   Текущий .env файл:');
  console.error('   ' + fs.readFileSync(envPath, 'utf8').replace(/\n/g, '\n   '));
  process.exit(1);
}

// ======================
// 4. ДОПОЛНИТЕЛЬНЫЕ ПРОВЕРКИ
// ======================
console.log('\n🔍 [REST API] Дополнительные проверки:');

// Проверяем что JWT_SECRET действительно установлен в config
if (!config.jwt.secret) {
  console.error('❌ [REST API] ОШИБКА: config.jwt.secret пустой!');
  process.exit(1);
}

console.log(`   ✅ config.jwt.secret доступен: ${config.jwt.secret.substring(0, 8)}...`);
console.log(`   ✅ JWT истекает через: ${config.jwt.accessExpiresIn}`);

// ======================
// 5. ИНФОРМАЦИЯ О КОНФИГУРАЦИИ
// ======================
console.log('\n✅ [REST API] Конфигурация успешно загружена!');
console.log(`   📊 Режим: ${config.env}`);
console.log(`   🔌 REST API: ${config.restApi.host}:${config.restApi.port}`);
console.log(`   📡 Signal Server: ${config.signalServer.host}:${config.signalServer.port}`);
console.log(`   🔐 JWT секрет: УСТАНОВЛЕН (${config.jwt.secret.length} символов)`);
console.log(`   🗄️  База данных: ${config.database.host}:${config.database.port}/${config.database.name}`);

// ======================
// 6. ГЕНЕРАЦИЯ ТЕСТОВОГО ТОКЕНА (для отладки)
// ======================
if (config.env === 'development') {
  console.log('\n🧪 [REST API] Тестовая информация для отладки:');
  try {
    const jwt = require('jsonwebtoken');
    const testPayload = { test: 'debug', timestamp: new Date().toISOString() };
    const testToken = jwt.sign(testPayload, config.jwt.secret, { expiresIn: '1m' });
    console.log(`   📝 Тестовый токен (первые 50 символов): ${testToken.substring(0, 50)}...`);
    
    // Проверяем что можем верифицировать
    const decoded = jwt.verify(testToken, config.jwt.secret);
    console.log(`   ✅ Тестовый токен валиден, payload:`, decoded);
  } catch (error) {
    console.error(`   ❌ Ошибка тестирования JWT: ${error.message}`);
  }
}

// ======================
// 7. ЭКСПОРТ КОНФИГА
// ======================
module.exports = config;