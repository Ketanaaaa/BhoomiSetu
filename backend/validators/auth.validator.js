/**
 * Validation for self-service registration.
 */
function validateRegistration(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

  const errors = [];
  if (!name) errors.push('Full name is required');
  else if (name.length > 100) errors.push('Full name must be 100 characters or fewer');

  if (!email) errors.push('Email is required');
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid email address');
  else if (email.length > 200) errors.push('Email must be 200 characters or fewer');

  if (!phone) errors.push('Phone number is required');
  else if (!/^[0-9+\-\s()]{7,20}$/.test(phone)) errors.push('Enter a valid phone number');

  if (!username) errors.push('Username is required');
  else if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) errors.push('Username must be 3-32 characters and contain only letters, numbers, and underscores');

  if (!password) errors.push('Password is required');
  else if (password.length > 128) errors.push('Password must be 128 characters or fewer');
  else if (password.length < 8) errors.push('Password must be at least 8 characters long');
  else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) errors.push('Password must contain at least one letter and one number');

  if (!confirmPassword) errors.push('Please confirm your password');
  else if (password && password !== confirmPassword) errors.push('Password and confirm password do not match');
  return { errors, values: { name, email, phone, username, password } };
}

module.exports = { validateRegistration };
