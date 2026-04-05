// shared/models/test-models.js
const { 
  User, 
  Chat, 
  Message, 
  Token, 
  ChatMember,
  checkDatabaseConnection,
  checkTablesHealth,
  getDatabaseStats
} = require('./index');

/**
 * Тестирование работы моделей Eliza Chat
 * Этот файл можно запустить для проверки корректности работы всех моделей
 * 
 * Запуск: node shared/models/test-models.js
 */

class ModelTester {
  constructor() {
    this.testResults = [];
    this.testUsers = [];
    this.testChats = [];
    this.testMessages = [];
    this.testTokens = [];
  }

  /**
   * Запускает все тесты
   */
  async runAllTests() {
    console.log('🚀 Запуск тестов моделей Eliza Chat\n');
    
    try {
      // 1. Проверка соединения с БД
      await this.testDatabaseConnection();
      
      // 2. Проверка состояния таблиц
      await this.testTablesHealth();
      
      // 3. Тестирование модели User
      await this.testUserModel();
      
      // 4. Тестирование модели Token
      await this.testTokenModel();
      
      // 5. Тестирование моделей Chat и ChatMember
      await this.testChatModels();
      
      // 6. Тестирование модели Message
      await this.testMessageModel();
      
      // 7. Финальная статистика
      await this.testFinalStats();
      
      // 8. Очистка тестовых данных
      await this.cleanupTestData();
      
    } catch (error) {
      console.error('❌ Критическая ошибка во время тестирования:', error);
    }
    
    // Вывод результатов
    this.printResults();
  }

  /**
   * Регистрирует результат теста
   */
  recordTest(name, success, message = '', details = null) {
    const result = {
      name,
      success,
      message,
      details,
      timestamp: new Date().toISOString()
    };
    
    this.testResults.push(result);
    
    const icon = success ? '✅' : '❌';
    console.log(`${icon} ${name}: ${message}`);
    
    if (details && !success) {
      console.log(`   Детали:`, details);
    }
  }

  /**
   * Тест 1: Проверка соединения с БД
   */
  async testDatabaseConnection() {
    const testName = 'Проверка соединения с БД';
    
    try {
      const isConnected = await checkDatabaseConnection();
      
      if (isConnected) {
        this.recordTest(testName, true, 'Соединение с PostgreSQL установлено');
      } else {
        this.recordTest(testName, false, 'Не удалось подключиться к БД');
      }
    } catch (error) {
      this.recordTest(testName, false, 'Ошибка при проверке соединения', error.message);
    }
  }

  /**
   * Тест 2: Проверка состояния таблиц
   */
  async testTablesHealth() {
    const testName = 'Проверка состояния таблиц';
    
    try {
      const health = await checkTablesHealth();
      
      if (health.database === 'connected') {
        let allTablesExist = true;
        const missingTables = [];
        
        for (const [table, info] of Object.entries(health.tables)) {
          if (info.status !== 'exists') {
            allTablesExist = false;
            missingTables.push(table);
          }
        }
        
        if (allTablesExist) {
          this.recordTest(testName, true, 'Все необходимые таблицы существуют', {
            tables: Object.keys(health.tables)
          });
        } else {
          this.recordTest(testName, false, 'Отсутствуют некоторые таблицы', {
            missing: missingTables
          });
        }
      } else {
        this.recordTest(testName, false, 'БД не подключена');
      }
    } catch (error) {
      this.recordTest(testName, false, 'Ошибка проверки таблиц', error.message);
    }
  }

  /**
   * Тест 3: Тестирование модели User
   */
  async testUserModel() {
    const testName = 'Тестирование модели User';
    console.log(`\n📋 ${testName}:`);
    
    try {
      // 3.1. Поиск существующего пользователя
      const existingUser = await User.findOne({});
      if (existingUser) {
        this.recordTest(`${testName} - Поиск пользователя`, true, 'Найден существующий пользователь', {
          user_id: existingUser.id,
          username: existingUser.username
        });
      } else {
        this.recordTest(`${testName} - Поиск пользователя`, false, 'Не найден ни один пользователь');
      }
      
      // 3.2. Создание тестового пользователя
      const testUserData = {
        username: `testuser_${Date.now()}`,
        email: `test_${Date.now()}@example.com`,
        password_hash: 'hashed_password_for_test',
        display_name: 'Тестовый пользователь'
      };
      
      const newUser = await User.create(testUserData);
      this.testUsers.push(newUser.id);
      
      this.recordTest(`${testName} - Создание пользователя`, true, 'Тестовый пользователь создан', {
        user_id: newUser.id,
        username: newUser.username
      });
      
      // 3.3. Поиск по ID
      const foundUser = await User.findById(newUser.id);
      if (foundUser && foundUser.id === newUser.id) {
        this.recordTest(`${testName} - Поиск по ID`, true, 'Пользователь найден по ID');
      } else {
        this.recordTest(`${testName} - Поиск по ID`, false, 'Не удалось найти пользователя по ID');
      }
      
      // 3.4. Обновление профиля
      const updateData = {
        display_name: 'Обновленное имя',
        bio: 'Тестовая биография'
      };
      
      const updatedUser = await User.update(newUser.id, updateData);
      if (updatedUser.display_name === updateData.display_name) {
        this.recordTest(`${testName} - Обновление профиля`, true, 'Профиль успешно обновлен');
      } else {
        this.recordTest(`${testName} - Обновление профиля`, false, 'Не удалось обновить профиль');
      }
      
      // 3.5. Поиск по username
      const userByUsername = await User.findOne({ username: testUserData.username });
      if (userByUsername) {
        this.recordTest(`${testName} - Поиск по username`, true, 'Пользователь найден по username');
      } else {
        this.recordTest(`${testName} - Поиск по username`, false, 'Не удалось найти пользователя по username');
      }
      
    } catch (error) {
      this.recordTest(testName, false, 'Ошибка тестирования модели User', error.message);
    }
  }

  /**
   * Тест 4: Тестирование модели Token
   */
  async testTokenModel() {
    const testName = 'Тестирование модели Token';
    console.log(`\n📋 ${testName}:`);
    
    try {
      if (this.testUsers.length === 0) {
        this.recordTest(`${testName}`, false, 'Нет тестовых пользователей для создания токена');
        return;
      }
      
      const userId = this.testUsers[0];
      
      // 4.1. Создание refresh токена
      const deviceInfo = {
        browser: 'Test Browser',
        os: 'Test OS',
        device: 'Test Device'
      };
      
      const tokenResult = await Token.createRefreshToken(userId, deviceInfo, '127.0.0.1');
      this.testTokens.push(tokenResult.refreshToken);
      
      this.recordTest(`${testName} - Создание токена`, true, 'Refresh токен создан', {
        user_id: userId,
        token_id: tokenResult.tokenRecord.id
      });
      
      // 4.2. Верификация токена
      const verifiedToken = await Token.verifyRefreshToken(tokenResult.refreshToken);
      if (verifiedToken && verifiedToken.user.id === userId) {
        this.recordTest(`${testName} - Верификация токена`, true, 'Токен успешно верифицирован');
      } else {
        this.recordTest(`${testName} - Верификация токена`, false, 'Не удалось верифицировать токен');
      }
      
      // 4.3. Генерация access токена
      const accessToken = Token.generateAccessToken({ id: userId, username: 'test' });
      if (accessToken && typeof accessToken === 'string') {
        this.recordTest(`${testName} - Генерация access токена`, true, 'Access токен сгенерирован');
      } else {
        this.recordTest(`${testName} - Генерация access токена`, false, 'Не удалось сгенерировать access токен');
      }
      
      // 4.4. Верификация access токена
      const decodedToken = Token.verifyAccessToken(accessToken);
      if (decodedToken && decodedToken.userId === userId) {
        this.recordTest(`${testName} - Верификация access токена`, true, 'Access токен верифицирован');
      } else {
        this.recordTest(`${testName} - Верификация access токена`, false, 'Не удалось верифицировать access токен');
      }
      
      // 4.5. Получение сессий пользователя
      const sessions = await Token.getUserSessions(userId);
      if (Array.isArray(sessions)) {
        this.recordTest(`${testName} - Получение сессий`, true, `Найдено ${sessions.length} сессий`);
      } else {
        this.recordTest(`${testName} - Получение сессий`, false, 'Не удалось получить сессии');
      }
      
    } catch (error) {
      this.recordTest(testName, false, 'Ошибка тестирования модели Token', error.message);
    }
  }

  /**
   * Тест 5: Тестирование моделей Chat и ChatMember
   */
  async testChatModels() {
    const testName = 'Тестирование моделей Chat и ChatMember';
    console.log(`\n📋 ${testName}:`);
    
    try {
      if (this.testUsers.length < 2) {
        // Создаем второго тестового пользователя
        const secondUserData = {
          username: `testuser2_${Date.now()}`,
          email: `test2_${Date.now()}@example.com`,
          password_hash: 'hashed_password_for_test_2',
          display_name: 'Второй тестовый пользователь'
        };
        
        const secondUser = await User.create(secondUserData);
        this.testUsers.push(secondUser.id);
      }
      
      const [userId1, userId2] = this.testUsers.slice(0, 2);
      
      // 5.1. Создание приватного чата
      const privateChat = await Chat.createChat(
        userId1,
        [userId1, userId2],
        'private'
      );
      
      this.testChats.push(privateChat.id);
      
      if (privateChat && privateChat.type === 'private') {
        this.recordTest(`${testName} - Создание приватного чата`, true, 'Приватный чат создан', {
          chat_id: privateChat.id,
          participants: [userId1, userId2]
        });
      } else {
        this.recordTest(`${testName} - Создание приватного чата`, false, 'Не удалось создать приватный чат');
      }
      
      // 5.2. Поиск приватного чата
      const foundPrivateChat = await Chat.findPrivateChat(userId1, userId2);
      if (foundPrivateChat && foundPrivateChat.id === privateChat.id) {
        this.recordTest(`${testName} - Поиск приватного чата`, true, 'Приватный чат найден');
      } else {
        this.recordTest(`${testName} - Поиск приватного чата`, false, 'Не удалось найти приватный чат');
      }
      
      // 5.3. Получение чатов пользователя
      const userChats = await Chat.getUserChats(userId1);
      if (Array.isArray(userChats) && userChats.some(chat => chat.id === privateChat.id)) {
        this.recordTest(`${testName} - Получение чатов пользователя`, true, `Найдено ${userChats.length} чатов`);
      } else {
        this.recordTest(`${testName} - Получение чатов пользователя`, false, 'Не удалось получить чаты пользователя');
      }
      
      // 5.4. Проверка участников чата через ChatMember
      const isMember1 = await ChatMember.isMember(privateChat.id, userId1);
      const isMember2 = await ChatMember.isMember(privateChat.id, userId2);
      
      if (isMember1 && isMember2) {
        this.recordTest(`${testName} - Проверка участников чата`, true, 'Оба пользователя являются участниками чата');
      } else {
        this.recordTest(`${testName} - Проверка участников чата`, false, 'Проблема с участниками чата');
      }
      
      // 5.5. Получение участников чата
      const chatMembers = await ChatMember.getChatMembers(privateChat.id);
      if (Array.isArray(chatMembers) && chatMembers.length === 2) {
        this.recordTest(`${testName} - Получение участников чата`, true, 'Участники чата получены');
      } else {
        this.recordTest(`${testName} - Получение участников чата`, false, 'Не удалось получить участников чата');
      }
      
      // 5.6. Создание группового чата (если нужно)
      if (this.testUsers.length >= 3) {
        const groupChat = await Chat.createChat(
          userId1,
          [userId1, userId2, this.testUsers[2]],
          'group',
          'Тестовый групповой чат'
        );
        
        this.testChats.push(groupChat.id);
        
        if (groupChat && groupChat.type === 'group') {
          this.recordTest(`${testName} - Создание группового чата`, true, 'Групповой чат создан');
        }
      }
      
    } catch (error) {
      this.recordTest(testName, false, 'Ошибка тестирования моделей чатов', error.message);
    }
  }

  /**
   * Тест 6: Тестирование модели Message
   */
  async testMessageModel() {
    const testName = 'Тестирование модели Message';
    console.log(`\n📋 ${testName}:`);
    
    try {
      if (this.testChats.length === 0 || this.testUsers.length < 2) {
        this.recordTest(testName, false, 'Нет тестовых чатов или пользователей для сообщений');
        return;
      }
      
      const chatId = this.testChats[0];
      const [userId1, userId2] = this.testUsers.slice(0, 2);
      
      // 6.1. Отправка сообщения
      const testMessage = await Message.sendMessage(
        chatId,
        userId1,
        'Тестовое сообщение',
        'text'
      );
      
      this.testMessages.push(testMessage.id);
      
      if (testMessage && testMessage.content === 'Тестовое сообщение') {
        this.recordTest(`${testName} - Отправка сообщения`, true, 'Сообщение отправлено', {
          message_id: testMessage.id,
          chat_id: chatId,
          sender_id: userId1
        });
      } else {
        this.recordTest(`${testName} - Отправка сообщения`, false, 'Не удалось отправить сообщение');
      }
      
      // 6.2. Получение сообщений чата
      const chatMessages = await Message.getChatMessages(chatId, userId1, { limit: 10 });
      if (Array.isArray(chatMessages) && chatMessages.some(msg => msg.id === testMessage.id)) {
        this.recordTest(`${testName} - Получение сообщений чата`, true, `Получено ${chatMessages.length} сообщений`);
      } else {
        this.recordTest(`${testName} - Получение сообщений чата`, false, 'Не удалось получить сообщения чата');
      }
      
      // 6.3. Редактирование сообщения
      const editedMessage = await Message.editMessage(
        testMessage.id,
        userId1,
        'Отредактированное тестовое сообщение'
      );
      
      if (editedMessage && editedMessage.content === 'Отредактированное тестовое сообщение') {
        this.recordTest(`${testName} - Редактирование сообщения`, true, 'Сообщение отредактировано');
      } else {
        this.recordTest(`${testName} - Редактирование сообщения`, false, 'Не удалось отредактировать сообщение');
      }
      
      // 6.4. Отправка сообщения с ответом
      const replyMessage = await Message.sendMessage(
        chatId,
        userId2,
        'Ответ на тестовое сообщение',
        'text',
        testMessage.id
      );
      
      this.testMessages.push(replyMessage.id);
      
      if (replyMessage && replyMessage.reply_to === testMessage.id) {
        this.recordTest(`${testName} - Отправка ответа`, true, 'Ответ отправлен');
      } else {
        this.recordTest(`${testName} - Отправка ответа`, false, 'Не удалось отправить ответ');
      }
      
      // 6.5. Пометка сообщений как прочитанных
      const markResult = await Message.markMessagesAsRead(
        chatId,
        userId2,
        [testMessage.id]
      );
      
      if (markResult && markResult.success) {
        this.recordTest(`${testName} - Пометка как прочитанных`, true, 'Сообщения помечены как прочитанные');
      } else {
        this.recordTest(`${testName} - Пометка как прочитанных`, false, 'Не удалось пометить сообщения как прочитанные');
      }
      
      // 6.6. Получение количества непрочитанных
      const unreadCount = await Message.getUnreadCount(chatId, userId1);
      this.recordTest(`${testName} - Количество непрочитанных`, true, `Непрочитанных: ${unreadCount}`);
      
    } catch (error) {
      this.recordTest(testName, false, 'Ошибка тестирования модели Message', error.message);
    }
  }

  /**
   * Тест 7: Финальная статистика
   */
  async testFinalStats() {
    const testName = 'Финальная статистика';
    console.log(`\n📋 ${testName}:`);
    
    try {
      const stats = await getDatabaseStats();
      
      if (stats.tables) {
        this.recordTest(`${testName}`, true, 'Статистика получена', {
          users: stats.tables.users?.total || 0,
          chats: stats.tables.chats?.total || 0,
          messages: stats.tables.messages?.total || 0,
          chat_members: stats.tables.chat_members?.total || 0
        });
      } else {
        this.recordTest(`${testName}`, false, 'Не удалось получить статистику');
      }
      
      // Вывод сводки по тестовым данным
      console.log('\n📊 Сводка тестовых данных:');
      console.log(`   Пользователи: ${this.testUsers.length}`);
      console.log(`   Чаты: ${this.testChats.length}`);
      console.log(`   Сообщения: ${this.testMessages.length}`);
      console.log(`   Токены: ${this.testTokens.length}`);
      
    } catch (error) {
      this.recordTest(testName, false, 'Ошибка получения статистики', error.message);
    }
  }

  /**
   * Очистка тестовых данных
   */
  async cleanupTestData() {
    const testName = 'Очистка тестовых данных';
    console.log(`\n🧹 ${testName}:`);
    
    try {
      let cleanedCount = 0;
      
      // Удаляем тестовые сообщения
      for (const messageId of this.testMessages) {
        try {
          await Message.delete(messageId);
          cleanedCount++;
        } catch (error) {
          // Игнорируем ошибки удаления
        }
      }
      
      // Удаляем тестовые чаты
      for (const chatId of this.testChats) {
        try {
          await Chat.delete(chatId);
          cleanedCount++;
        } catch (error) {
          // Игнорируем ошибки удаления
        }
      }
      
      // Отзываем тестовые токены
      for (const token of this.testTokens) {
        try {
          await Token.revokeToken(token, 'test_cleanup');
          cleanedCount++;
        } catch (error) {
          // Игнорируем ошибки удаления
        }
      }
      
      // Удаляем тестовых пользователей
      for (const userId of this.testUsers) {
        try {
          await User.delete(userId);
          cleanedCount++;
        } catch (error) {
          // Игнорируем ошибки удаления
        }
      }
      
      this.recordTest(testName, true, `Очищено ${cleanedCount} тестовых записей`);
      
    } catch (error) {
      this.recordTest(testName, false, 'Ошибка очистки тестовых данных', error.message);
    }
  }

  /**
   * Вывод результатов тестирования
   */
  printResults() {
    console.log('\n' + '='.repeat(50));
    console.log('📈 РЕЗУЛЬТАТЫ ТЕСТИРОВАНИЯ МОДЕЛЕЙ');
    console.log('='.repeat(50));
    
    const totalTests = this.testResults.length;
    const passedTests = this.testResults.filter(r => r.success).length;
    const failedTests = totalTests - passedTests;
    
    console.log(`Всего тестов: ${totalTests}`);
    console.log(`✅ Успешно: ${passedTests}`);
    console.log(`❌ Провалено: ${failedTests}`);
    console.log(`📊 Успешность: ${Math.round((passedTests / totalTests) * 100)}%`);
    
    if (failedTests > 0) {
      console.log('\n❌ Проваленные тесты:');
      this.testResults
        .filter(r => !r.success)
        .forEach((test, index) => {
          console.log(`   ${index + 1}. ${test.name}: ${test.message}`);
          if (test.details) {
            console.log(`      ${test.details}`);
          }
        });
    }
    
    console.log('\n' + '='.repeat(50));
    
    if (failedTests === 0) {
      console.log('🎉 Все тесты пройдены успешно! Модели готовы к использованию.');
    } else {
      console.log('⚠️  Некоторые тесты провалены. Проверьте конфигурацию и логи.');
    }
  }
}

/**
 * Запуск тестов
 */
async function runTests() {
  const tester = new ModelTester();
  await tester.runAllTests();
}

/**
 * Запуск конкретного теста
 */
async function runSpecificTest(testName) {
  const tester = new ModelTester();
  
  switch (testName) {
    case 'database':
      await tester.testDatabaseConnection();
      await tester.testTablesHealth();
      break;
    case 'user':
      await tester.testUserModel();
      break;
    case 'token':
      await tester.testTokenModel();
      break;
    case 'chat':
      await tester.testChatModels();
      break;
    case 'message':
      await tester.testMessageModel();
      break;
    case 'stats':
      await tester.testFinalStats();
      break;
    default:
      console.log(`Неизвестный тест: ${testName}`);
      console.log('Доступные тесты: database, user, token, chat, message, stats');
      return;
  }
  
  tester.printResults();
}

// Экспорт для использования в других файлах
module.exports = {
  ModelTester,
  runTests,
  runSpecificTest
};

// Если файл запущен напрямую, запускаем все тесты
if (require.main === module) {
  const args = process.argv.slice(2);
  
  if (args.length > 0) {
    // Запуск конкретного теста
    runSpecificTest(args[0]).catch(console.error);
  } else {
    // Запуск всех тестов
    runTests().catch(console.error);
  }
}