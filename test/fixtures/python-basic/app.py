import os

# Using DATABASE_URL - declared in .env.example
db_url = os.environ.get("DATABASE_URL")

# Using SECRET_KEY - declared in .env.example
secret = os.getenv("SECRET_KEY")

# Using AWS_REGION - NOT in .env.example (should be flagged)
aws_region = os.environ["AWS_REGION"]

print(f"Connected to {db_url}")
