// rest-api/src/controllers/user.controller.js
const { User } = require('../../../shared/models');

module.exports = {
  // 🔹 ПОЛУЧИТЬ СВОЙ ПРОФИЛЬ
  getProfile: async (req, res) => {
    try {
      const user = await User.findById(req.user.id);
      
      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'Пользователь не найден'
        });
      }

      res.json({
        success: true,
        user: User.toPrivateJSON(user)
      });
    } catch (error) {
      console.error('Ошибка получения профиля:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при получении профиля'
      });
    }
  },

  // 🔹 ОБНОВИТЬ ПРОФИЛЬ
  updateProfile: async (req, res) => {
    try {
      const { display_name, avatar_url, bio, status } = req.body;
      
      const updateData = {};
      if (display_name !== undefined) updateData.display_name = display_name;
      if (avatar_url !== undefined) updateData.avatar_url = avatar_url;
      if (bio !== undefined) updateData.bio = bio;
      if (status !== undefined) updateData.status = status;

      const updatedUser = await User.updateProfile(req.user.id, updateData);

      res.json({
        success: true,
        message: 'Профиль обновлен',
        user: User.toPrivateJSON(updatedUser)
      });
    } catch (error) {
      console.error('Ошибка обновления профиля:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при обновлении профиля'
      });
    }
  },

  // 🔹 СМЕНА ПАРОЛЯ
  changePassword: async (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;

      if (!currentPassword || !newPassword) {
        return res.status(400).json({
          success: false,
          error: 'Требуется текущий и новый пароль'
        });
      }

      await User.changePassword(req.user.id, currentPassword, newPassword);

      res.json({
        success: true,
        message: 'Пароль успешно изменен'
      });
    } catch (error) {
      console.error('Ошибка смены пароля:', error);
      res.status(400).json({
        success: false,
        error: error.message || 'Ошибка при смене пароля'
      });
    }
  },

  // 🔹 ПОИСК ПОЛЬЗОВАТЕЛЕЙ
  searchUsers: async (req, res) => {
    try {
      const { query, limit = 20, offset = 0 } = req.query;

      if (!query || query.trim() === '') {
        return res.status(400).json({
          success: false,
          error: 'Поисковый запрос не может быть пустым'
        });
      }

      const users = await User.search(query.trim(), req.user.id, {
        limit: parseInt(limit),
        offset: parseInt(offset)
      });

      res.json({
        success: true,
        users,
        pagination: {
          query,
          limit: parseInt(limit),
          offset: parseInt(offset),
          hasMore: users.length === parseInt(limit)
        }
      });
    } catch (error) {
      console.error('Ошибка поиска пользователей:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при поиске пользователей'
      });
    }
  },

  // 🔹 ПОЛУЧИТЬ ПОЛЬЗОВАТЕЛЯ ПО ID
  getUserById: async (req, res) => {
    try {
      const userId = parseInt(req.params.id);
      
      if (isNaN(userId)) {
        return res.status(400).json({
          success: false,
          error: 'Неверный ID пользователя'
        });
      }

      const user = await User.findById(userId);
      
      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'Пользователь не найден'
        });
      }

      res.json({
        success: true,
        user: User.toPublicJSON(user)
      });
    } catch (error) {
      console.error('Ошибка получения пользователя:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при получении пользователя'
      });
    }
  },

  // 🔹 ОБНОВИТЬ НАСТРОЙКИ
  updateSettings: async (req, res) => {
    try {
      const { settings } = req.body;

      if (!settings || typeof settings !== 'object') {
        return res.status(400).json({
          success: false,
          error: 'Настройки должны быть объектом'
        });
      }

      const updatedSettings = await User.updateSettings(req.user.id, settings);

      res.json({
        success: true,
        message: 'Настройки обновлены',
        settings: updatedSettings
      });
    } catch (error) {
      console.error('Ошибка обновления настроек:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при обновлении настроек'
      });
    }
  },

  // 🔹 ПОЛУЧИТЬ ОНЛАЙН ПОЛЬЗОВАТЕЛЕЙ
  getOnlineUsers: async (req, res) => {
    try {
      const { limit = 50 } = req.query;

      const onlineUsers = await User.getOnlineUsers(parseInt(limit));

      res.json({
        success: true,
        users: onlineUsers,
        count: onlineUsers.length
      });
    } catch (error) {
      console.error('Ошибка получения онлайн пользователей:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при получении онлайн пользователей'
      });
    }
  }
};