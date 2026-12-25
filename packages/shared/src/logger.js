export const createLogger = (service) => {
  const write = (level, message, extra) => {
    const line = `${new Date().toISOString()} [${service}] ${level.toUpperCase()} ${message}`;
    const out = level === "error" ? console.error : console.log;
    extra === undefined ? out(line) : out(line, extra);
  };

  return {
    info: (message, extra) => write("info", message, extra),
    warn: (message, extra) => write("warn", message, extra),
    error: (message, extra) => write("error", message, extra),
  };
};
