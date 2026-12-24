/**
 * Thrown by middleware/controllers to short-circuit a request with an HTTP
 * error. The central error handler (middleware/error-handler.js) turns it
 * into a JSON response: { error: message, ...extra }.
 */
class HttpError extends Error {
  constructor(status, message, extra = {}, headers = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
    this.headers = headers;
  }
}

module.exports = { HttpError };
