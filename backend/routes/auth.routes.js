/**
 * Auth endpoints.
 */
const ctrl = require('../controllers/auth.controller');
const { rateLimit } = require('../middleware/rate-limit');

module.exports = function authRoutes(router) {
  router.post('/api/auth/register', rateLimit('register', 'Too many registration attempts. Please try again later.'), ctrl.register);
  router.post('/api/auth/verify', rateLimit('verify', 'Too many verification attempts. Please try again later.'), ctrl.verify);
  router.post('/api/auth/resend-verification', rateLimit('resend', 'Too many verification requests. Please try again later.'), ctrl.resendVerification);
  router.post('/api/auth/login', rateLimit('login', 'Too many login attempts. Please try again later.'), ctrl.login);
  router.get('/api/auth/google', ctrl.googleStart);
  router.get('/api/auth/google/callback', ctrl.googleCallback);
  router.post('/api/auth/logout', ctrl.logout);
  router.get('/api/auth/me', ctrl.me);
};
