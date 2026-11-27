# MeetingLens Frontend

Next.js frontend for the Meeting Decision Extractor.

## Expected backend

FastAPI:
- `http://localhost:8000`
- REST prefix: `/api`
- WebSocket: `/ws/meetings/{meeting_id}`

## Demo flow

1. Start the FastAPI backend.
2. Start this frontend with `npm install` and `npm run dev`.
3. Open `http://localhost:3000`.
4. Click **New Meeting**.
5. Select a `.wav` file such as the project's `dummy_meeting.wav`.
6. Click **Upload & Process**.
7. Watch processing status and WebSocket events.
8. Review transcript, action items, and decisions.
9. Change an action item status from Pending to Completed.

The frontend maps API records into its display types in `src/lib/api.ts`; the backend remains the source of truth for meeting IDs, status, and extracted data.

The frontend does not implement browser microphone recording. It uses the existing backend WAV-processing pipeline.

## Environment

Copy `.env.example` to `.env.local` if needed:

```env
NEXT_PUBLIC_API_BASE=http://localhost:8000/api
```
