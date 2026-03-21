import os

# Using DATABASE_URL - declared in .env.example
db_url = os.environ.get("DATABASE_URL")

# Using SECRET_KEY - declared in .env.example
secret = os.getenv("SECRET_KEY")

# Using MAIL_API_KEY - NOT in .env.example (should be flagged)
mail_api_key = os.environ["MAIL_API_KEY"]

print(f"Connected to {db_url}")
