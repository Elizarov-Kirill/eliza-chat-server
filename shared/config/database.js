// shared/config/database.js
const { Pool } = require('pg');
require('dotenv').config({ path: '../../.env' }); // загружаем .env

class Database {
  constructor() {
    // Синглтон - один экземпляр на всё приложение
    if (Database.instance) {
      return Database.instance;
    }
    
    // 🔹 СОЗДАЁМ ПУЛ СОЕДИНЕНИЙ
    this.pool = new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 5432,
      database: process.env.DB_NAME || 'eliza_db',
      user: process.env.DB_USER || 'eliza_server',
      password: process.env.DB_PASSWORD || 'brK3dTZ132QeQww9',
      max: parseInt(process.env.DB_POOL_MAX) || 20,
      idleTimeoutMillis: parseInt(process.env.DB_POOL_IDLE_TIMEOUT) || 30000,
      connectionTimeoutMillis: 2000,
    });
    
    // 🔹 НАСТРАИВАЕМ ОБРАБОТЧИКИ
    this.setupEventHandlers();
    
    // 🔹 ТЕСТИРУЕМ ПОДКЛЮЧЕНИЕ
    this.testConnection();
    
    Database.instance = this;
  }
  
  // 🔹 НАСТРОЙКА ОБРАБОТЧИКОВ СОБЫТИЙ
  setupEventHandlers() {
    this.pool.on('connect', () => {
      console.log('✅ Новое подключение к PostgreSQL');
    });
    
    this.pool.on('error', (err) => {
      console.error('❌ Ошибка в пуле соединений PostgreSQL:', err);
    });
    
    this.pool.on('remove', () => {
      console.log('🔌 Соединение закрыто');
    });
  }
  
  // 🔹 ТЕСТ ПОДКЛЮЧЕНИЯ
  async testConnection() {
    try {
      const client = await this.pool.connect();
      await client.query('SELECT 1 + 1 AS result');
      client.release();
      console.log('🎉 PostgreSQL подключен успешно');
    } catch (error) {
      console.error('❌ Ошибка подключения к PostgreSQL:', error.message);
      process.exit(1); // Завершаем процесс при ошибке подключения
    }
  }
  
  // 🔹 ВЫПОЛНИТЬ ЗАПРОС (основной метод)
  async query(text, params) {
    const start = Date.now();
    
    try {
      const result = await this.pool.query(text, params);
      const duration = Date.now() - start;
      
      // Логируем запросы в development
      if (process.env.NODE_ENV === 'development') {
        console.log('📝 SQL запрос:', {
          text,
          params: params || [],
          duration: `${duration}ms`,
          rows: result.rowCount
        });
      }
      
      return result;
    } catch (error) {
      console.error('❌ Ошибка выполнения SQL:', {
        query: text,
        params: params || [],
        error: error.message,
        stack: error.stack
      });
      throw error;
    }
  }
  
  // 🔹 ПОЛУЧИТЬ КЛИЕНТА ДЛЯ ТРАНЗАКЦИИ
  async getClient() {
    const client = await this.pool.connect();
    
    // Добавляем методы для транзакций
    const { query, release } = client;
    
    // Таймаут на запросы клиента
    const timeout = setTimeout(() => {
      console.error('⚠️ Клиент БД висит более 10 секунд');
    }, 10000);
    
    // Переопределяем release
    client.release = () => {
      clearTimeout(timeout);
      release.apply(client);
    };
    
    return client;
  }
  
  // 🔹 ВЫПОЛНИТЬ ТРАНЗАКЦИЮ
  async transaction(callback) {
    const client = await this.getClient();
    
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  
  // 🔹 ПОЛУЧИТЬ СТАТУС ПУЛА
  getStatus() {
    return {
      totalCount: this.pool.totalCount,
      idleCount: this.pool.idleCount,
      waitingCount: this.pool.waitingCount
    };
  }
  
  // 🔹 ЗАКРЫТЬ ПУЛ (при завершении приложения)
  async close() {
    await this.pool.end();
    console.log('🔒 Пул соединений PostgreSQL закрыт');
  }
}

// 🔹 СОЗДАЁМ И ЭКСПОРТИРУЕМ ЕДИНСТВЕННЫЙ ЭКЗЕМПЛЯР
const database = new Database();
module.exports = database;
