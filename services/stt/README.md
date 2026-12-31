# STT API

Coordinator on App and HTTPS workers on d0 / 2fe. See [deployment and API documentation](../../docs/deployment/stt-api.md).

The worker unit selects [Telegram TinyASR](https://huggingface.co/TelegramMessenger/TinyASR). See the [worker upgrade and rollback guide](tinyasr/README.md). Existing installations without an engine setting retain whisper.cpp.

This is an independent, standard-library-only Go module. From this directory run `GOWORK=off go test ./...` and `GOWORK=off go build .`.
