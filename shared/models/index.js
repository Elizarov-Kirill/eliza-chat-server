const User = require('./User');
const Chat = require('./Chat');
const Message = require('./Message');
const Token = require('./Token');
const ChatMember = require('./ChatMember');

async function checkDatabaseConnection() {
  try {
    const database = require('../config/database');
    
    const result = await database.query('SELECT NOW() as time, 1 as connected');
    
    return {
      connected: true,
      timestamp: result.rows[0].time,
      message: 'PostgreSQL connection successful'
    };
  } catch (error) {
    console.error('❌ Database connection error:', error.message);
    
    return {
      connected: false,
      error: error.message,
      message: 'PostgreSQL connection failed'
    };
  }
}

async function closeDatabaseConnections() {
  try {
    const database = require('../config/database');
    await database.close();
    console.log('✅ PostgreSQL connections closed');
  } catch (error) {
    console.error('❌ Error closing database connections:', error);
  }
}

module.exports = {
  User,
  Chat,
  Message,
  Token,
  ChatMember,
  checkDatabaseConnection,
  closeDatabaseConnections
};
