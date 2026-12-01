# EduAI — Pro IDE & Terminal Developer Workflow (`IDE_DEV_WORKFLOW.md`)

Everything runs inside **Antigravity IDE** and your terminal—zero external browser or Postman desktop switching.

---

## 1. Localhost Viewing Inside Antigravity IDE (Pro Setup)
1. **One-Shortcut Boot + Port-Gated IDE Preview (`Cmd+Shift+B`):**
   - Runs **FastAPI (`:8000`)** + **Next.js (`:3000`)** in split IDE terminals.
   - Polls `:8000/health` and `:3000` until both respond `200 OK` (no blank `ERR_CONNECTION_REFUSED` tab), then opens `http://localhost:3000` directly inside Antigravity IDE's built-in **Simple Browser**.
2. **Split-Pane Coding + Live Preview / Swagger:**
   - Press `Cmd+Shift+P` -> **`Simple Browser: Show`** -> enter `http://localhost:3000` or `http://localhost:8000/docs` (FastAPI Swagger UI).
   - Drag the Simple Browser tab to a right split pane (`View -> Editor Layout -> Two Columns`) so code is on the left and live EduAI UI / Swagger is on the right while hot-reloading.
3. **Single-Command Terminal Full Stack:**
   ```bash
   make dev        # starts :8000 + :3000 together; Ctrl+C stops both cleanly
   ```

---

## 2. Terminal + IDE API Testing & Living Docs (Bruno CLI + Postman CLI + REST Client + HTTPie)

### A. Bruno (`bruno-api-client.bruno` in IDE + `bru` CLI in Terminal)
Every endpoint, payload, assertion, and `docs {}` block lives in [docs/api/](api/) inside git:
- **In IDE:** Click the **Bruno** icon -> **Open Collection** -> `EduAI/docs/api` -> select **`Local`** env -> click **Send**.
- **In Terminal (runs the entire suite with assertions & latency):**
  ```bash
  make api-bru
  # or directly:
  cd docs/api && bru run --env Local
  # single request:
  cd docs/api && bru run 03-sandboxes/verify-math.bru --env Local
  ```

### B. Postman CLI (`postman`) in Terminal
```bash
# Quick ad-hoc request
postman request http://127.0.0.1:8000/health

# Run a POST request from terminal
postman request --method POST http://127.0.0.1:8000/api/v1/sandbox/verify-math \
  --header "Content-Type: application/json" \
  --body '{"student_latex":"x^3 + C","expected_latex":"3x^2","mode":"integral"}'
```

### C. Inline IDE REST Client (`humao.rest-client`) & Terminal HTTPie (`http`)
- Open [docs/api/eduai.http](api/eduai.http) and click **`Send Request`** directly above any request (`humao.rest-client` is installed).
- Or run `http GET :8000/health` / `make api-health` in terminal.
i