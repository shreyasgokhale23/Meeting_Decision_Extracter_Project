# Meeting Decision Extractor

MeetingLens turns WAV recordings into speaker-labeled transcripts, action items, and decisions. The Next.js frontend calls a FastAPI backend, which runs the Whisper + Diart + NLP pipeline and stores results in MongoDB.

## Run the full stack with Docker

From the repository root:

```sh
docker compose -f backend/compose.yaml up --build
```

Open the frontend at `http://localhost:3000` and the API docs at `http://localhost:8000/docs`. Before the first audio run, provide an `HF_TOKEN` with access to the pyannote models used by Diart. Whisper downloads its selected model on first use.

For local development, start MongoDB, install `backend/requirements.txt`, run `uvicorn app.main:app --reload` from `backend`, and run the frontend from `frontend`. See [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md) for setup details.

## Screenshots
![Dashboard – live transcript, action items and live summary](image.png)
![Action items, decisions, transcript tabs and meeting summary](image-1.png)