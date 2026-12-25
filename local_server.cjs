#!/usr/bin/env node
process.env.PORT = '5000';
process.env.BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET || '';
process.env.BETTER_AUTH_URL = 'http://localhost:5000';
process.env.CLIENT_URL = 'http://localhost:3000';
process.env.CORS_ORIGIN = 'http://localhost:3000';
process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || '';
process.env.GROQ_MODEL = 'openai/gpt-oss-20b';

require('dotenv').config({ path: __dirname + '/.env' });

// Now start the compiled server
require('./dist/server.js');
