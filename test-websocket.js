// ~/eliza-chat-server/test-websocket.js
const WebSocket = require('ws');
const url = require('url');

const WS_URL = 'ws://195.133.145.249:3000';
const TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOjQyLCJ1c2VybmFtZSI6InRlc3QxMjM0NSIsImVtYWlsIjoidGVzdDEyMzQ1QHRlc3QxMS5jb20iLCJyZWZyZXNoVG9rZW5JZCI6IjE1MGU1NzE2LWUyMTEtNGY0ZS1iOGI5LTJjOTQ5OWRiZDA1OCIsInR5cGUiOiJhY2Nlc3MiLCJpYXQiOjE3NzEwNTM0MjYsImV4cCI6MTc3MTA1NDMyNn0.dtcfCJ-jwekx6YR4iNXpgIW7ckVWPZ7vVgqOq32xZVE';

console.log('🔧 Тестирование WebSocket подключения...');
console.log(`URL: ${WS_URL}?token=${TOKEN.substring(0, 20)}...`);

const ws = new WebSocket(`${WS_URL}?token=${TOKEN}`);

ws.on('open', function open() {
    console.log('✅ WebSocket соединение открыто');
    
    // Отправляем ping каждые 20 секунд
    setInterval(() => {
        console.log('📤 Отправка ping...');
        ws.send(JSON.stringify({ type: 'ping' }));
    }, 20000);
    
    // Отправляем тестовое сообщение через 5 секунд
    setTimeout(() => {
        console.log('📤 Отправка тестового сообщения...');
        ws.send(JSON.stringify({
            type: 'send_message',
            chatId: 16,
            content: 'Тестовое сообщение из диагностики',
            messageType: 'text',
            metadata: '{}'
        }));
    }, 5000);
});

ws.on('message', function incoming(data) {
    console.log('📨 Получено сообщение:');
    try {
        const message = JSON.parse(data.toString());
        console.log('   Тип:', message.type);
        console.log('   Данные:', JSON.stringify(message, null, 2).substring(0, 200) + '...');
    } catch (e) {
        console.log('   Сырые данные:', data.toString().substring(0, 200));
    }
});

ws.on('ping', function ping() {
    console.log('❤️ Получен ping от сервера');
});

ws.on('pong', function pong() {
    console.log('❤️ Получен pong от сервера');
});

ws.on('close', function close(code, reason) {
    console.log(`🔒 Соединение закрыто: ${code} ${reason}`);
});

ws.on('error', function error(err) {
    console.error('❌ Ошибка WebSocket:', err.message);
});

// Выводим статистику каждые 10 секунд
setInterval(() => {
    console.log(`📊 Статус соединения: ${ws.readyState}`);
    // 0 = CONNECTING, 1 = OPEN, 2 = CLOSING, 3 = CLOSED
}, 10000);
