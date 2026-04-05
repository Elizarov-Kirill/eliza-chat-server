// rest-api/src/controllers/auth.controller.js
const { User } = require('../../../shared/models');
const TokenClass = require('../../../shared/models/Token');

// ❌ Убираем немедленное создание экземпляра
// const tokenInstance = new TokenClass();

// ✅ Ленивая инициализация
let tokenInstance = null;

function getTokenInstance() {
  if (!tokenInstance) {
    tokenInstance = new TokenClass();
  }
  return tokenInstance;
}

module.exports = {
  register: async (req, res) => {
    try {
      const tokenInstance = getTokenInstance(); // Получаем экземпляр при вызове
      
      const { username, email, password, displayName } = req.body;
      const user = await User.register({
        username,
        email,
        password,
        display_name: displayName || username
      });

      const deviceInfo = {
        userAgent: req.headers['user-agent'],
        platform: 'web'
      };
      
      const { refreshToken: refreshTokenValue, tokenRecord } = await tokenInstance.createRefreshToken(
        user.id,
        deviceInfo,
        req.ip
      );

      const accessToken = tokenInstance.generateAccessToken(
        {
          id: user.id,
          username: user.username,
          email: user.email
        },
        tokenRecord.id
      );

      res.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          displayName: user.display_name
        },
        tokens: {
          accessToken,
          refreshToken: refreshTokenValue
        }
      });

    } catch (error) {
      console.error('Ошибка регистрации:', error);
      res.status(400).json({
        success: false,
        error: error.message
      });
    }
  },

  login: async (req, res) => {
    try {
      const tokenInstance = getTokenInstance(); // Получаем экземпляр при вызове
      
      const { email, password } = req.body;
      const user = await User.login(email, password);

      const deviceInfo = {
        userAgent: req.headers['user-agent'],
        platform: 'web'
      };
      
      const { refreshToken: refreshTokenValue, tokenRecord } = await tokenInstance.createRefreshToken(
        user.id,
        deviceInfo,
        req.ip
      );

      const accessToken = tokenInstance.generateAccessToken(
        {
          id: user.id,
          username: user.username,
          email: user.email
        },
        tokenRecord.id
      );

      res.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          displayName: user.display_name
        },
        tokens: {
          accessToken,
          refreshToken: refreshTokenValue
        }
      });

    } catch (error) {
      console.error('Ошибка входа:', error);
      res.status(401).json({
        success: false,
        error: error.message
      });
    }
  },

  refresh: async (req, res) => {
    try {
      const tokenInstance = getTokenInstance(); // Получаем экземпляр при вызове
      
      const { refreshToken: refreshTokenValue } = req.body;

      if (!refreshTokenValue) {
        return res.status(400).json({
          success: false,
          error: 'Refresh токен обязателен'
        });
      }

      const tokenInfo = await tokenInstance.verifyRefreshToken(refreshTokenValue);

      if (!tokenInfo) {
        return res.status(401).json({
          success: false,
          error: 'Недействительный refresh токен'
        });
      }

      const user = tokenInfo.user;
      const tokenRecord = tokenInfo.token;

      const accessToken = tokenInstance.generateAccessToken(
        {
          id: user.id,
          username: user.username,
          email: user.email
        },
        tokenRecord.id
      );

      res.json({
        success: true,
        accessToken
      });

    } catch (error) {
      console.error('Ошибка обновления токена:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при обновлении токена'
      });
    }
  },

  logout: async (req, res) => {
    try {
      const tokenInstance = getTokenInstance(); // Получаем экземпляр при вызове
      
      const { refreshToken } = req.body;

      if (refreshToken) {
        await tokenInstance.revokeToken(refreshToken, 'logout');
      }

      res.json({
        success: true,
        message: 'Выход выполнен успешно'
      });

    } catch (error) {
      console.error('Ошибка выхода:', error);
      res.status(500).json({
        success: false,
        error: 'Ошибка при выходе'
      });
    }
  }
};