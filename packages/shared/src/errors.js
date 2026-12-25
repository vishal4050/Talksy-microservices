export class ErrorHandler extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
  }
}

export const TryCatch = (handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (error) {
    next(error);
  }
};

const normalise = (err) => {
  if (err.code === 11000)
    return [400, `Duplicate field - ${Object.keys(err.keyPattern).join(",")}`];
  if (err.name === "CastError") return [400, `Invalid Format of ${err.path}`];
  if (err.name === "ValidationError") return [400, err.message];
  if (err.type === "entity.parse.failed") return [400, "Invalid JSON"];
  if (err.code === "LIMIT_FILE_SIZE") return [400, "File is too large"];
  if (err.name === "MulterError") return [400, err.message];

  const status = err.statusCode || err.status || 500;
  // Never send internal error text to the browser.
  return [status, status === 500 ? "Internal Server Error" : err.message];
};

export const errorMiddleware = (logger) => (err, req, res, _next) => {
  const [status, message] = normalise(err);
  if (status >= 500)
    logger.error(`${req.method} ${req.originalUrl} -> ${status}`, err);
  if (res.headersSent) return res.end();
  res.status(status).json({ success: false, message });
};
