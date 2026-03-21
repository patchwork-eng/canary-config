package main

import (
	"fmt"
	"os"
)

func main() {
	// Using DATABASE_URL - declared in .env.example
	dbURL := os.Getenv("DATABASE_URL")

	// Using API_TOKEN - declared in .env.example
	token := os.Getenv("API_TOKEN")

	// Using CACHE_URL - NOT in .env.example (should be flagged)
	cacheURL := os.Getenv("CACHE_URL")

	fmt.Printf("DB: %s, Token: %s, Cache: %s\n", dbURL, token, cacheURL)
}
