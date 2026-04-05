const jwt = require('jsonwebtoken');
const crypto = require('crypto');

class TokenUtils {
    // Генерация access token (JWT)
    // Исправленная версия generateAccessToken
static generateAccessToken(userId, sessionId) {
    console.log('🔧 generateAccessToken called with:', {
        userId: userId,
        sessionId: sessionId,
        userIdType: typeof userId,
        sessionIdType: typeof sessionId
    });
    
    return jwt.sign(
        {
            userId: Number(userId),           // ← ОБЯЗАТЕЛЬНО число!
            sessionId: Number(sessionId),     // ← ОБЯЗАТЕЛЬНО число!
            type: 'access',
            iat: Math.floor(Date.now() / 1000)
        },
        process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET,
        {
                expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "24h",
            algorithm: 'HS256'
        }
    );
}

// Также исправьте verifyAccessToken:
static verifyAccessToken(token) {
    try {
        const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET, {
            algorithms: ['HS256']
        });

        console.log('🔧 verifyAccessToken decoded:', {
            userId: decoded.userId,
            sessionId: decoded.sessionId,
            userIdType: typeof decoded.userId,
            sessionIdType: typeof decoded.sessionId
        });

        // ОБЯЗАТЕЛЬНО преобразуем к числам
        decoded.userId = Number(decoded.userId);
        decoded.sessionId = Number(decoded.sessionId);

        return decoded;
    } catch (error) {
        console.error('Access token verification failed:', error.message);
        return null;
    }
}

    // Генерация refresh token
    static generateRefreshToken(userId, deviceId) {
        const refreshToken = jwt.sign(
            {
                userId,
                deviceId,
                type: 'refresh',
                iat: Math.floor(Date.now() / 1000)
            },
            process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET + '_refresh',
            {
                expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '90d',
                algorithm: 'HS256'
            }
        );

        // Хэшируем для безопасного хранения в БД
        const hash = crypto
            .createHash('sha256')
            .update(refreshToken)
            .digest('hex');

        return { refreshToken, hash };
    }

    // Верификация refresh token
    static verifyRefreshToken(token) {
        try {
            return jwt.verify(token, process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET + '_refresh', {
                algorithms: ['HS256']
            });
        } catch (error) {
            console.error('Refresh token verification failed:', error.message);
            return null;
        }
    }

    // Хэширование токена для blacklist
    static hashToken(token) {
        return crypto.createHash('sha256').update(token).digest('hex');
    }
}

module.exports = TokenUtils;
