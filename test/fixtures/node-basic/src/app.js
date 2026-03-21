const express = require('express');

// Using DATABASE_URL - declared in .env.example
const dbUrl = process.env.DATABASE_URL;

// Using API_KEY - declared in .env.example
const apiKey = process.env.API_KEY;

// Using REDIS_URL - NOT in .env.example (should be flagged)
const redisUrl = process.env.REDIS_URL;

const app = express();
const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
