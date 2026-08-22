.PHONY: web backend dev build zip

web:
	cd frontend && npm install && npm run dev

backend:
	cd backend && python3 -m uvicorn app.main:app --reload --host 127.0.0.1 --port 9180

dev:
	@echo "Run 'make backend' and 'make web' in two terminals"

build:
	./scripts/build.sh

zip:
	cd .. && zip -r hermes-admin-console.zip hermes-admin-console -x '*/node_modules/*' '*/.venv/*' '*/data/*'
