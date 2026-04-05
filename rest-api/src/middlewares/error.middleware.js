const errorHandler = (err, req, res, next) => {
  console.error('💥 Ошибка:', err.message);
  
  const statusCode = err.statusCode || 500;
  const response = {
    success: false,
    error: err.message || 'Внутренняя ошибка сервера'
  };
  
  if (process.env.NODE_ENV === 'development') {
    response.stack = err.stack;
  }
  
  res.status(statusCode).json(response);
};

module.exports = { errorHandler };