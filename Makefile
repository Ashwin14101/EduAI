.PHONY: dev backend frontend api-bru api-health check test

# Start FastAPI (:8000) + Next.js (:3000) together; Ctrl+C stops both cleanly
dev:
	@echo "Starting EduAI Backend (:8000) + Frontend (:3000)..."
	@bash -c 'trap "kill 0" EXIT INT TERM; \
	  backend/.venv/bin/uvicorn backend.app.main:app --reload --reload-dir backend/app --host 127.0.0.1 --port 8000 & \
	  npm --prefix frontend run dev -- --port 3000 & \
	  wait'

backend:
	backend/.venv/bin/uvicorn backend.app.main:app --reload --reload-dir backend/app --host 127.0.0.1 --port 8000

frontend:
	npm --prefix frontend run dev -- --port 3000

# Run full Bruno API test collection from terminal
api-bru:
	cd docs/api && bru run --env Local

# Quick terminal health check via HTTPie / Postman CLI
api-health:
	@http --check-status GET http://127.0.0.1:8000/health || postman request http://127.0.0.1:8000/health

# Full backend + frontend verification
check:
	backend/.venv/bin/ruff check backend
	backend/.venv/bin/mypy backend/app
	backend/.venv/bin/pytest backend/tests -q
	npm --prefix frontend run typecheck
	npm --prefix frontend run build

test: check
