const { createLogger, format, transports } = require('winston');
const path = require('path');
const config = require('../config');

// Создаем логгер
const logger = createLogger({
  level: config.logLevel || 'info',
  format: format.combine(
    format.timestamp({
      format: 'YYYY-MM-DD HH:mm:ss'
    }),
    format.errors({ stack: true }),
    format.splat(),
    format.json()
  ),
  defaultMeta: { service: 'signal-server' },
  transports: [
    // Файлы логов
    new transports.File({ 
      filename: path.join(__dirname, '../../logs/signal-error.log'), 
      level: 'error' 
    }),
    new transports.File({ 
      filename: path.join(__dirname, '../../logs/signal-combined.log') 
    }),
    // Консоль
    new transports.Console({
      format: format.combine(
        format.colorize(),
        format.printf(({ timestamp, level, message, service }) => {
          return `${timestamp} [${service}] ${level}: ${message}`;
        })
      )
    })
  ]
});

// Быстрые методы
logger.debug = (message) => logger.log('debug', message);
logger.info = (message) => logger.log('info', message);
logger.warn = (message) => logger.log('warn', message);
logger.error = (message) => logger.log('error', message);

module.exports = logger;