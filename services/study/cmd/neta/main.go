package main

import (
	"context"
	"encoding/json"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/neta"
	"log"
	"os"
)

func main() {
	feed, err := neta.Fetch(context.Background())
	if err != nil {
		log.Fatal(err)
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	if err := enc.Encode(feed); err != nil {
		log.Fatal(err)
	}
}
