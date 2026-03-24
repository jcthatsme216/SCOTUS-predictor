# SCOTUS Oracle — AI Supreme Court Ruling Predictor

Full-stack RAG system for predicting Supreme Court rulings.

## Architecture

```
User Question
      │
      ├─► ChromaDB (semantic search on case PDFs)
      │         └─ sentence-transformers embeddings
      │
      ├─► SQLite  (structured query on voting records CSV)
      │         └─ justice × topic × direction × vote
      │
      └─► Claude (synthesis + prediction per justice)
```

## Stack

| Layer | Tech |
|-------|------|
| Backend | FastAPI + Python |
| Vector DB | ChromaDB (local, persistent) |
| Structured DB | SQLite via SQLAlchemy |
| Embeddings | sentence-transformers `all-MiniLM-L6-v2` (local) |
| LLM | Claude claude-sonnet-4-20250514 |
| Frontend | React (Vite) |

---

## Setup

### 1. Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

Create a `.env` file in `backend/`:
```
ANTHROPIC_API_KEY=sk-ant-...
```

Start the server:
```bash
uvicorn main:app --reload --port 8000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

---

## Ingesting Data

### Case PDFs
Go to the **Ingest Data** tab and upload any SCOTUS opinion PDF.
- Text is extracted, chunked (~800 chars with 150-char overlap)
- Each chunk is embedded and stored in ChromaDB
- Safe to re-upload (upsert logic)

### Voting Records CSV
Upload a CSV with justice voting history. Flexible column mapping — supported names:

| Field | Accepted Column Names |
|-------|-----------------------|
| justice | justice, judge, name, justice_name |
| case_name | case_name, case, title, case_title |
| year | year, term, decision_year |
| topic | topic, issue, issue_area, subject |
| vote | vote, decision, position, ruling |
| direction | direction, ideology, lean, leaning |
| notes | notes, note, comments, dissent_text |

A sample CSV is provided at `data/csv/sample_votes.csv` with 30+ recent SCOTUS decisions.

---

## Query Flow

1. User submits a legal question
2. Backend runs **parallel retrieval**:
   - ChromaDB: top-6 semantic matches from case text
   - SQLite: up to 40 matching voting records (filtered by justice name + topic keywords)
3. Both result sets are merged into a context block
4. Claude synthesizes a prediction for each justice with:
   - PREDICTION: AFFIRM / REVERSE / SWING
   - CONFIDENCE: HIGH / MEDIUM / LOW
   - REASONING: citing specific records from the retrieved data
5. Final coalition + outcome prediction

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | /health | Stats: chunk count, vote record count |
| POST | /ingest/pdf | Upload + ingest a case PDF |
| POST | /ingest/csv | Upload + ingest a voting records CSV |
| POST | /query | Main prediction endpoint |
| DELETE | /reset | Wipe all data (dev use) |

---

## Data Sources

For real justice voting data, the best public sources are:
- **SCDB** (Supreme Court Database): http://scdb.wustl.edu — comprehensive votes back to 1946
- **Oyez.org** — case summaries and oral arguments
- **CourtListener** — full opinion PDFs via API
