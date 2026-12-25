import { INTERNAL_KEY_HEADER } from "./auth.js";
import { env } from "./env.js";
import { ErrorHandler } from "./errors.js";

/** HTTP client for calling another service's /internal routes. */
export const createServiceClient = (name, baseUrl, { timeout = 5000 } = {}) => {
  const request = async (method, path, body) => {
    const isForm = body instanceof FormData;
    let response;

    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          [INTERNAL_KEY_HEADER]: env("INTERNAL_API_KEY"),
          ...(body && !isForm ? { "content-type": "application/json" } : {}),
        },
        body: isForm ? body : body && JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (cause) {
      const error = new ErrorHandler(
        `${name} is unavailable, please try again`, 503
      );
      error.cause = cause;
      throw error;
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new ErrorHandler(data.message || `${name} failed`, response.status);
    return data;
  };

  return {
    get: (path) => request("GET", path),
    post: (path, body) => request("POST", path, body),
    del: (path, body) => request("DELETE", path, body),
  };
};

export const serviceUrls = {
  user: () => env("USER_SERVICE_URL", "http://localhost:4001"),
  chat: () => env("CHAT_SERVICE_URL", "http://localhost:4002"),
  message: () => env("MESSAGE_SERVICE_URL", "http://localhost:4003"),
  media: () => env("MEDIA_SERVICE_URL", "http://localhost:4004"),
  realtime: () => env("REALTIME_SERVICE_URL", "http://localhost:4005"),
  admin: () => env("ADMIN_SERVICE_URL", "http://localhost:4006"),
};
