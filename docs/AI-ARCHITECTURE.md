# AI Features Architecture & Documentation

## Overview
Two AI-powered features have been integrated into `study-reservation-pbse-feature-database-infra-FINAL`:
1. **AI Library Assistant (Floating Chatbot)** — `/v1/ai/chat` + `AiChatbot.tsx`
2. **AI Student Research Analytics Dashboard** — `/v1/ai/analytics` + `AiAnalytics.tsx`

---

## 1. Architecture & Data Flow

### AI Library Assistant
`Student/Staff -> AiChatbot.tsx -> POST /v1/ai/chat -> authenticate.js -> assistant.js -> (MCP search_library_docs + live DB) -> Response`
- **RAG Knowledge Base (`service/src/ai/rag.js`)**: Grounded chunks covering library operating hours, study room locations, 15-minute check-in/cleanup rule, cancellation & ETag concurrency rules, role scopes, and portal navigation.
- **Live DB Context**: Queries `store/rooms.js` (`findAllRooms`, `findConflictingReservation`) and `store/reservations.js` (`findReservationPreview`) filtered strictly through `auth/ownership.js` (`canAccessObject`) and `reservations:read` scope checks.
- **Privacy**: Students only see their own reservations; `student-limited` is informed about missing `reservations:read` scope; unauthenticated callers receive `401 Unauthorized`.

### AI Student Research Analytics
`Queries -> store/ai.js (Anonymized) -> embeddings.js -> clusterQueries() -> assistant.js (buildResearchAnalytics) -> GET /v1/ai/analytics -> AiAnalytics.tsx`
- **Zero-dependency Semantic NLP (`service/src/ai/embeddings.js`)**: Combines token unigrams, stemmed roots, character 3-grams, and semantic concept expansion into L2-normalized sparse vectors, scored with cosine similarity and grouped via centroid clustering (`threshold = 0.34`).
  - Example: `"AI for medical diagnosis"`, `"Machine learning in healthcare"`, and `"Deep learning for disease detection"` cluster together under **AI & Machine Learning in Healthcare**.
- **Catalog Gap Analysis**: Compares semantic demand clusters against `library_catalog` holdings to distinguish **Actual Catalog Holdings / Gap Status** (`Adequate`, `Limited Supply`, `High Gap`) from **AI-Generated Acquisition Recommendations**.

---

## 2. Database Schema Changes (`service/src/store/ai.js`)
Tables are created idempotently on boot without modifying the frozen `service/db/schema.sql`:
- **`research_queries`**: `id`, `query_text`, `normalized_text`, `academic_domain`, `source`, `is_sample`, `created_at`. Stores **no** user IDs, names, or emails. Seeded with clearly labeled sample baseline queries (`is_sample = 1`) when empty, plus live anonymized queries (`is_sample = 0`) from chatbot research questions.
- **`library_catalog`**: `id`, `title`, `author`, `resource_type`, `academic_domain`, `keywords`, `available_copies`, `total_copies`, `location`.

---

## 3. Setup & Running Locally
No external AI API keys are required; all NLP, RAG, and semantic clustering run locally inside the Node.js service.
- **Backend**: `cd service && npm start` (runs on `http://localhost:8080`)
- **Frontend**: `cd frontend && npm run dev` (runs on `http://localhost:3000`)
- **Tests**: `cd service && npm test`
