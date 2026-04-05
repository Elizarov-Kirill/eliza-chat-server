// shared/models/User.js
const BaseModel = require('./base/BaseModel');
const bcrypt = require('bcrypt');
const crypto = require('crypto');

class User extends BaseModel {
  constructor() {
    super('users');
  }

  // 🔹 СОЗДАТЬ ПОЛЬЗОВАТЕЛЯ (базовый метод)
  async create(userData) {
    // Добавляем дату создания
    const data = {
      ...userData,
      created_at: new Date(),
      last_seen: new Date(),
      is_online: false
    };
    
    return await super.create(data);
  }

  // 🔹 РЕГИСТРАЦИЯ ПОЛЬЗОВАТЕЛЯ (ИСПРАВЛЕННЫЙ!)
  async register(userData) {
    const { username, email, password, display_name } = userData;

    // Проверка уникальности - ИСПРАВЛЕНО!
    const existingUser = await this.findOne({ email });
    
    if (existingUser) {
      throw new Error('Пользователь с таким email уже существует');
    }

    // Проверяем уникальность username
    const existingUsername = await this.findOne({ username });
    
    if (existingUsername) {
      throw new Error('Пользователь с таким username уже существует');
    }

    // Хеширование пароля
    const saltRounds = 10;
    const password_hash = await bcrypt.hash(password, saltRounds);

    // Создание пользователя
    const newUser = await this.create({
      username,
      email,
      password_hash,
      display_name: display_name || username,
      settings: { theme: 'light', notifications: true, language: 'ru' }
    });

    return this.toPublicJSON(newUser);
  }

  // 🔹 АВТОРИЗАЦИЯ (ИСПРАВЛЕННЫЙ!)
  async login(emailOrUsername, password, deviceInfo = null, ipAddress = null) {
    // Ищем пользователя по email или username - ИСПРАВЛЕНО!
    const query = `
      SELECT * FROM users 
      WHERE email = $1 OR username = $1 
      LIMIT 1
    `;
    
    let user;
    
    try {
      const result = await this.db.query(query, [emailOrUsername]);
      user = result.rows[0];
    } catch (error) {
      console.error('Error in login query:', error);
      throw error;
    }

    if (!user) {
      throw new Error('Пользователь не найден');
    }

    // Проверяем пароль
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      throw new Error('Неверный пароль');
    }

    // Обновляем статус онлайн
    await this.update(user.id, {
      is_online: true,
      last_seen: new Date()
    });

    // Возвращаем пользователя (без пароля)
    return this.toPrivateJSON(user);
  }

  // 🔹 ПОИСК ПОЛЬЗОВАТЕЛЯ ПО EMAIL ИЛИ USERNAME (новый метод)
  async findByEmailOrUsername(emailOrUsername) {
    const query = `
      SELECT * FROM users 
      WHERE email = $1 OR username = $1 
      LIMIT 1
    `;
    
    try {
      const result = await this.db.query(query, [emailOrUsername]);
      return result.rows[0] || null;
    } catch (error) {
      console.error('Error finding user by email or username:', error);
      throw error;
    }
  }

  // 🔹 ПОЛУЧИТЬ ПОЛЬЗОВАТЕЛЯ ПО ID
  async findById(id) {
    const user = await super.findById(id);
    return user ? this._sanitizeUser(user) : null;
  }

  // 🔹 ПОЛУЧИТЬ ПОЛЬЗОВАТЕЛЯ ПО EMAIL
  async findByEmail(email) {
    return await this.findOne({ email });
  }

  // 🔹 ПОЛУЧИТЬ ПОЛЬЗОВАТЕЛЯ ПО USERNAME
  async findByUsername(username) {
    return await this.findOne({ username });
  }

  // 🔹 ОБНОВИТЬ ПОЛЬЗОВАТЕЛЯ
  async update(id, data) {
    // Убираем поля, которые нельзя обновлять напрямую
    const { id: _, password_hash, created_at, ...safeData } = data;
    safeData.updated_at = new Date();
    
    return await super.update(id, safeData);
  }

  // 🔹 СМЕНА ПАРОЛЯ
  async changePassword(userId, oldPassword, newPassword) {
    const user = await this.findById(userId);
    
    if (!user) {
      throw new Error('Пользователь не найден');
    }

    // Проверяем старый пароль
    const isValidPassword = await bcrypt.compare(oldPassword, user.password_hash);
    if (!isValidPassword) {
      throw new Error('Неверный текущий пароль');
    }

    // Хешируем новый пароль
    const saltRounds = 10;
    const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);

    // Обновляем пароль
    await this.update(userId, {
      password_hash: newPasswordHash
    });

    return true;
  }

  // 🔹 СБРОС ПАРОЛЯ (начало процесса)
  async requestPasswordReset(email) {
    const user = await this.findByEmail(email);
    
    if (!user) {
      throw new Error('Пользователь с таким email не найден');
    }

    // Генерируем токен сброса
    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetTokenExpiry = new Date(Date.now() + 3600000); // 1 час

    return {
      userId: user.id,
      resetToken,
      expiresAt: resetTokenExpiry
    };
  }

  // 🔹 ОБНОВИТЬ ПРОФИЛЬ
  async updateProfile(userId, updateData) {
    const allowedFields = ['display_name', 'avatar_url', 'bio', 'status'];
    const filteredData = {};
    
    for (const key in updateData) {
      if (allowedFields.includes(key)) {
        filteredData[key] = updateData[key];
      }
    }
    
    const updatedUser = await this.update(userId, filteredData);
    return this.toPublicJSON(updatedUser);
  }

  // 🔹 ОБНОВИТЬ НАСТРОЙКИ
  async updateSettings(userId, newSettings) {
    const user = await this.findById(userId);
    
    if (!user) {
      throw new Error('Пользователь не найден');
    }

    // Объединяем текущие настройки с новыми
    const currentSettings = user.settings || {};
    const mergedSettings = { ...currentSettings, ...newSettings };

    const updatedUser = await this.update(userId, {
      settings: mergedSettings
    });

    return updatedUser.settings;
  }

  // 🔹 ОБНОВИТЬ СТАТУС ОНЛАЙН
  async updateOnlineStatus(userId, isOnline) {
    return await this.update(userId, {
      is_online: isOnline,
      last_seen: new Date()
    });
  }

  // 🔹 ПОМЕТИТЬ КАК АКТИВНОГО
  async updateLastSeen(userId) {
    return await this.update(userId, {
      last_seen: new Date()
    });
  }

  // 🔹 ПОИСК ПОЛЬЗОВАТЕЛЕЙ
  async search(searchTerm, currentUserId = null, options = {}) {
    const { limit = 20, offset = 0 } = options;
    
    const query = `
      SELECT id, username, display_name, email, avatar_url, bio, 
             status, is_online, last_seen, created_at
      FROM users
      WHERE (username ILIKE $1 OR display_name ILIKE $1 OR email ILIKE $1)
        AND id != $2
      ORDER BY 
        CASE 
          WHEN username ILIKE $1 THEN 1
          WHEN display_name ILIKE $1 THEN 2
          WHEN email ILIKE $1 THEN 3
          ELSE 4
        END,
        created_at DESC
      LIMIT $3 OFFSET $4
    `;
    
    const result = await this.db.query(query, [
      `%${searchTerm}%`,
      currentUserId || 0,
      limit,
      offset
    ]);
    
    return result.rows.map(user => this._sanitizeUser(user));
  }

  // 🔹 ПОЛУЧИТЬ ПОЛЬЗОВАТЕЛЕЙ ОНЛАЙН
  async getOnlineUsers(limit = 50) {
    const query = `
      SELECT id, username, display_name, avatar_url, status, last_seen
      FROM users
      WHERE is_online = true
      ORDER BY last_seen DESC
      LIMIT $1
    `;
    
    const result = await this.db.query(query, [limit]);
    return result.rows.map(user => this._sanitizeUser(user));
  }

  // 🔹 САНИТАРИЗАЦИЯ ПОЛЬЗОВАТЕЛЯ (удаление приватных данных)
  _sanitizeUser(user) {
    if (!user) return null;
    
    const { password_hash, ...safeUser } = user;
    return safeUser;
  }

  // 🔹 ДЛЯ ОБЩЕГО ИСПОЛЬЗОВАНИЯ (JSON API)
  toJSON(user) {
    return {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      bio: user.bio,
      status: user.status,
      is_online: user.is_online,
      last_seen: user.last_seen,
      created_at: user.created_at
    };
  }

  // 🔹 ПУБЛИЧНЫЙ ПРОФИЛЬ (для других пользователей)
  toPublicJSON(user) {
    return {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      bio: user.bio,
      status: user.status,
      is_online: user.is_online,
      last_seen: user.last_seen
    };
  }

  // 🔹 ПРИВАТНЫЙ ПРОФИЛЬ (для владельца)
  toPrivateJSON(user) {
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      bio: user.bio,
      status: user.status,
      is_online: user.is_online,
      last_seen: user.last_seen,
      created_at: user.created_at,
      settings: user.settings || {}
    };
  }

  // 🔹 ДЛЯ ОТОБРАЖЕНИЯ В ЧАТЕ
  serializeForChat(user) {
    return {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      is_online: user.is_online,
      last_seen: user.last_seen
    };
  }

  // 🔹 ВЫХОД
  async logout(userId) {
    return await this.update(userId, {
      is_online: false,
      last_seen: new Date()
    });
  }

  // 🔹 ПРОВЕРИТЬ УНИКАЛЬНОСТЬ EMAIL
  async isEmailUnique(email, excludeUserId = null) {
    let query = 'SELECT id FROM users WHERE email = $1';
    const params = [email];
    
    if (excludeUserId) {
      query += ' AND id != $2';
      params.push(excludeUserId);
    }
    
    const result = await this.db.query(query, params);
    return result.rows.length === 0;
  }

  // 🔹 ПРОВЕРИТЬ УНИКАЛЬНОСТЬ USERNAME
  async isUsernameUnique(username, excludeUserId = null) {
    let query = 'SELECT id FROM users WHERE username = $1';
    const params = [username];
    
    if (excludeUserId) {
      query += ' AND id != $2';
      params.push(excludeUserId);
    }
    
    const result = await this.db.query(query, params);
    return result.rows.length === 0;
  }

  // 🔹 ВАЛИДАЦИЯ ПАРОЛЯ
  validatePassword(password) {
    if (!password || password.length < 6) {
      throw new Error('Пароль должен быть не менее 6 символов');
    }
    return true;
  }

  // 🔹 ВАЛИДАЦИЯ EMAIL
  validateEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new Error('Некорректный email адрес');
    }
    return true;
  }
}

// Экспортируем экземпляр (Singleton)
module.exports = new User();