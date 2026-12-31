# Chatbot legacy source

The active chatbot API has moved to the .NET AI module at `Backend/Module/AI`. The Python files here are retained as legacy source for features that are not currently exposed by the running API; they are not built or started by the current Compose deployment.

To run the active API, see [`deploy/chatbot/README.md`](../deploy/chatbot/README.md). It keeps using the existing MariaDB `conversations` and `messages` tables and the Gemini provider configuration.
