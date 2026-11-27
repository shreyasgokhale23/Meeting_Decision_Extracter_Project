import hashlib
import asyncio
import os
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from typing import Any

from bson import ObjectId
from fastapi import (
    FastAPI,
    HTTPException,
    Query,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.encoders import jsonable_encoder
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pymongo import ASCENDING, DESCENDING, AsyncMongoClient, ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.models import AIResult, MeetingCreate
from app.realtime import sockets
from app.services.ai_service import (
    extract_result_parts,
    process_meeting_audio,
)


MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
MONGODB_DATABASE = os.getenv("MONGODB_DATABASE", "meeting_backend")
CORS_ORIGINS = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if origin.strip()]


def public_document(document: dict[str, Any]) -> dict[str, Any]:
    result = dict(document)
    result["id"] = str(result.pop("_id"))
    return jsonable_encoder(result)


def segment_key(result: AIResult) -> str:
    # Stable key makes retries safe without requiring a field outside the agreed contract.
    raw = "\x1f".join((result.meeting_id, result.speaker_id, result.timestamp.isoformat(), result.text))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = AsyncMongoClient(MONGODB_URI, tz_aware=True, serverSelectionTimeoutMS=5000)
    app.state.mongo = client
    app.state.db = client[MONGODB_DATABASE]
    app.state.processing_tasks = set()
    await client.admin.command("ping")
    await app.state.db.meetings.create_index([("meeting_id", ASCENDING)], unique=True)
    await app.state.db.transcripts.create_index([("meeting_id", ASCENDING), ("timestamp", DESCENDING)])
    await app.state.db.transcripts.create_index([("segment_key", ASCENDING)], unique=True)
    await app.state.db.action_items.create_index([("meeting_id", ASCENDING), ("segment_key", ASCENDING)], unique=True)
    await app.state.db.action_items.create_index([("meeting_id", ASCENDING), ("status", ASCENDING)])
    await app.state.db.decisions.create_index([("meeting_id", ASCENDING), ("segment_key", ASCENDING)], unique=True)
    try:
        yield
    finally:
        if app.state.processing_tasks:
            await asyncio.gather(*app.state.processing_tasks, return_exceptions=True)
        await client.close()


app = FastAPI(title="Meeting Backend API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

def extract_transcripts_from_result(result: Any, extracted_transcripts: Any) -> list:
    """
    Extract transcript turns from AudioMeetingResult.

    The AI pipeline exposes the speaker-aware transcript through
    result.speaker_transcript.

    The backend stores these original speaker transcript turns
    in the MongoDB transcripts collection.
    """

    # 1. If extract_result_parts() already returned transcripts,
    #    use them.
    if extracted_transcripts:
        return list(extracted_transcripts)

    # 2. AudioMeetingResult's actual speaker-aware transcript.
    speaker_transcript = getattr(result, "speaker_transcript", None)

    if speaker_transcript:
        return list(speaker_transcript)

    # 3. Dictionary fallback.
    if isinstance(result, dict):
        speaker_transcript = result.get("speaker_transcript")

        if speaker_transcript:
            return list(speaker_transcript)

    return []
async def process_uploaded_meeting(
    meeting_id: str,
    audio_path: str,
) -> None:
    """
    Run the AI/NLP pipeline in the background and persist
    the resulting transcript, action items and decisions.
    """

    db = app.state.db

    # Mark meeting as processing.
    await db.meetings.update_one(
        {"meeting_id": meeting_id},
        {"$set": {"status": "processing"}},
    )

    try:
        # Notify frontend that processing has started.
        await sockets.publish(
            meeting_id,
            {
                "event": "meeting_processing_started",
                "data": {
                    "meeting_id": meeting_id,
                    "status": "processing",
                },
            },
        )

        # ---------------------------------------------------------
        # 1. Run the existing AI/NLP pipeline
        # ---------------------------------------------------------
        result = await run_in_threadpool(
            process_meeting_audio, audio_path=audio_path, meeting_id=meeting_id
        )

        # Extract actions and decisions using the existing helper.
        extracted_transcripts, actions, decisions = extract_result_parts(result)

        # IMPORTANT:
        # If extract_result_parts() does not return transcript turns,
        # retrieve them directly from the actual AI result.
        transcripts = extract_transcripts_from_result(
            result,
            extracted_transcripts,
        )

        print(
            f"AI result for {meeting_id}: "
            f"transcripts={len(transcripts)}, "
            f"actions={len(actions)}, "
            f"decisions={len(decisions)}"
        )

        now = datetime.now(UTC)

        # ---------------------------------------------------------
        # 2. Store transcript segments
        # ---------------------------------------------------------
        for item in transcripts:

            if hasattr(item, "model_dump"):
                item = item.model_dump(mode="python")

            elif hasattr(item, "dict"):
                item = item.dict()

            if not isinstance(item, dict):
                continue

            transcript = dict(item)

            # Always associate transcript with the current meeting.
            transcript["meeting_id"] = meeting_id
            transcript["received_at"] = now

            # Preserve the important transcript fields.
            speaker_id = str(
                transcript.get("speaker_id")
                or transcript.get("speaker")
                or "unknown"
            )

            speaker = transcript.get("speaker")

            timestamp = transcript.get("timestamp") or transcript.get("start_time")
            if timestamp is None and transcript.get("start") is not None:
                seconds = max(0, int(float(transcript["start"])))
                timestamp = f"{seconds // 3600:02d}:{(seconds % 3600) // 60:02d}:{seconds % 60:02d}"
            timestamp = str(timestamp or "")

            text = str(
                transcript.get("text")
                or ""
            )

            # Stable key for idempotent retries.
            raw = "\x1f".join(
                (
                    meeting_id,
                    speaker_id,
                    timestamp,
                    text,
                )
            )

            segment_key = hashlib.sha256(
                raw.encode("utf-8")
            ).hexdigest()

            transcript["speaker_id"] = speaker_id
            transcript["speaker"] = speaker
            transcript["timestamp"] = timestamp
            transcript["text"] = text
            transcript["segment_key"] = segment_key

            await db.transcripts.update_one(
                {"segment_key": segment_key},
                {
                    "$setOnInsert": transcript,
                },
                upsert=True,
            )

        # ---------------------------------------------------------
        # 3. Store action items
        # ---------------------------------------------------------
        for item in actions:

            if hasattr(item, "model_dump"):
                item = item.model_dump(mode="python")

            elif hasattr(item, "dict"):
                item = item.dict()

            if not isinstance(item, dict):
                continue

            action = dict(item)

            action["meeting_id"] = meeting_id
            action.setdefault("status", "Pending")
            action["updated_at"] = now

            speaker_id = str(
                action.get("speaker_id")
                or action.get("speaker")
                or "unknown"
            )

            timestamp = str(
                action.get("timestamp")
                or ""
            )

            text = str(
                action.get("action")
                or action.get("text")
                or ""
            )

            raw = "\x1f".join(
                (
                    meeting_id,
                    speaker_id,
                    timestamp,
                    text,
                )
            )

            segment_key = hashlib.sha256(
                raw.encode("utf-8")
            ).hexdigest()

            action["segment_key"] = segment_key

            # IMPORTANT:
            # created_at is ONLY inside $setOnInsert.
            # Do not put created_at inside action/$set.
            await db.action_items.update_one(
                {
                    "meeting_id": meeting_id,
                    "segment_key": segment_key,
                },
                {
                    "$set": action,
                    "$setOnInsert": {
                        "created_at": now,
                    },
                },
                upsert=True,
            )

        # ---------------------------------------------------------
        # 4. Store decisions
        # ---------------------------------------------------------
        for item in decisions:

            if hasattr(item, "model_dump"):
                item = item.model_dump(mode="python")

            elif hasattr(item, "dict"):
                item = item.dict()

            if not isinstance(item, dict):
                continue

            decision = dict(item)

            decision["meeting_id"] = meeting_id
            decision["updated_at"] = now

            speaker_id = str(
                decision.get("speaker_id")
                or decision.get("speaker")
                or "unknown"
            )

            timestamp = str(
                decision.get("timestamp")
                or ""
            )

            text = str(
                decision.get("decision")
                or ""
            )

            raw = "\x1f".join(
                (
                    meeting_id,
                    speaker_id,
                    timestamp,
                    text,
                )
            )

            segment_key = hashlib.sha256(
                raw.encode("utf-8")
            ).hexdigest()

            decision["segment_key"] = segment_key

            # IMPORTANT:
            # created_at is ONLY inside $setOnInsert.
            await db.decisions.update_one(
                {
                    "meeting_id": meeting_id,
                    "segment_key": segment_key,
                },
                {
                    "$set": decision,
                    "$setOnInsert": {
                        "created_at": now,
                    },
                },
                upsert=True,
            )

        # ---------------------------------------------------------
        # 5. Mark meeting as completed ONLY after persistence
        # ---------------------------------------------------------
        await db.meetings.update_one(
            {"meeting_id": meeting_id},
            {
                "$set": {
                    "status": "completed",
                    "error": None,
                    "completed_at": now,
                }
            },
        )

        # ---------------------------------------------------------
        # 6. Notify frontend
        # ---------------------------------------------------------
        await sockets.publish(
            meeting_id,
            {
                "event": "meeting_processing_completed",
                "data": {
                    "meeting_id": meeting_id,
                    "status": "completed",
                    "transcript_count": len(transcripts),
                    "action_count": len(actions),
                    "decision_count": len(decisions),
                },
            },
        )

        print(
            f"Meeting processing completed for {meeting_id}: "
            f"{len(transcripts)} transcripts, "
            f"{len(actions)} actions, "
            f"{len(decisions)} decisions"
        )

    except Exception as exc:

        print(
            f"Meeting processing failed for {meeting_id}: {exc}"
        )

        # Mark meeting as failed.
        await db.meetings.update_one(
            {"meeting_id": meeting_id},
            {
                "$set": {
                    "status": "failed",
                    "error": str(exc),
                }
            },
        )

        # Notify frontend.
        await sockets.publish(
            meeting_id,
            {
                "event": "meeting_processing_failed",
                "data": {
                    "meeting_id": meeting_id,
                    "error": str(exc),
                },
                "message": str(exc),
            },
        )

    finally:
        # Delete uploaded temporary audio.
        try:
            if os.path.exists(audio_path):
                os.remove(audio_path)
        except Exception as exc:
            print(
                f"Could not delete temporary audio file: {exc}"
            )

@app.get("/health")
async def health() -> dict[str, str]:
    await app.state.db.command("ping")
    return {"status": "ok", "database": "connected"}


@app.post("/api/meetings", status_code=201)
async def create_meeting(payload: MeetingCreate):
    now = datetime.now(UTC)
    meeting = {
        "meeting_id": payload.meeting_id,
        "title": payload.title,
        "started_at": payload.started_at or now,
        "created_at": now,
    }
    try:
        await app.state.db.meetings.insert_one(meeting)
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="meeting_id already exists") from None
    return public_document(meeting)

@app.post("/api/meetings/{meeting_id}/audio", status_code=202)
async def upload_meeting_audio(
    meeting_id: str,
    file: UploadFile,
):
    """
    Upload a WAV meeting recording and process it
    through the existing AI/NLP pipeline.
    """

    meeting = await app.state.db.meetings.find_one(
        {"meeting_id": meeting_id},
        {"_id": 1},
    )

    if not meeting:
        raise HTTPException(
            status_code=404,
            detail="meeting not found",
        )

    filename = file.filename or ""

    if not filename.lower().endswith(".wav"):
        raise HTTPException(
            status_code=400,
            detail="Only WAV files are supported",
        )

    upload_dir = os.path.join(
        os.path.dirname(os.path.dirname(__file__)),
        "uploads",
    )

    os.makedirs(upload_dir, exist_ok=True)

    audio_path = os.path.join(upload_dir, f"{ObjectId()}.wav")

    try:
        with open(audio_path, "wb") as output:
            while True:
                chunk = await file.read(1024 * 1024)

                if not chunk:
                    break

                output.write(chunk)

    finally:
        await file.close()

    task = asyncio.create_task(process_uploaded_meeting(meeting_id, audio_path))
    app.state.processing_tasks.add(task)
    task.add_done_callback(app.state.processing_tasks.discard)

    return {
        "accepted": True,
        "meeting_id": meeting_id,
        "status": "processing",
        "message": "Audio uploaded and processing started.",
    }

@app.get("/api/meetings")
async def list_meetings(limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    cursor = app.state.db.meetings.find().sort("created_at", DESCENDING).skip(offset).limit(limit)
    return [public_document(item) async for item in cursor]


@app.get("/api/meetings/{meeting_id}")
async def get_meeting(meeting_id: str):
    meeting = await app.state.db.meetings.find_one({"meeting_id": meeting_id})
    if not meeting:
        raise HTTPException(status_code=404, detail="meeting not found")
    return public_document(meeting)


@app.post("/api/meetings/{meeting_id}/segments", status_code=202)
async def process_segment(meeting_id: str, payload: AIResult):
    if payload.meeting_id != meeting_id:
        raise HTTPException(status_code=422, detail="path meeting_id must match payload meeting_id")
    db = app.state.db
    if not await db.meetings.find_one({"meeting_id": meeting_id}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="meeting not found; create it first")

    key = segment_key(payload)
    now = datetime.now(UTC)
    transcript = payload.model_dump(mode="python")
    transcript.update({"segment_key": key, "received_at": now})
    # Persist the original validated AI result for every classification, including retries.
    await db.transcripts.update_one({"segment_key": key}, {"$setOnInsert": transcript}, upsert=True)

    result = payload.model_dump(mode="json")
    if payload.type == "ACTION":
        action_doc = {
            "meeting_id": meeting_id,
            "segment_key": key,
            "speaker": payload.speaker,
            "speaker_id": payload.speaker_id,
            "responsible_person": payload.responsible_person,
            "action": payload.action,
            "deadline_text": payload.deadline_text,
            "deadline_normalized": payload.deadline_normalized,
            "status": payload.status or "Pending",
            "timestamp": payload.timestamp,
            "updated_at": now,
        }
        await db.action_items.find_one_and_update(
            {"meeting_id": meeting_id, "segment_key": key},
            {"$set": action_doc, "$setOnInsert": {"created_at": now}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
    elif payload.type == "DECISION":
        decision_doc = {
            "meeting_id": meeting_id,
            "segment_key": key,
            "speaker": payload.speaker,
            "speaker_id": payload.speaker_id,
            "decision": payload.decision,
            "timestamp": payload.timestamp,
            "updated_at": now,
        }
        await db.decisions.update_one(
            {"meeting_id": meeting_id, "segment_key": key},
            {"$set": decision_doc, "$setOnInsert": {"created_at": now}},
            upsert=True,
        )

    await sockets.publish(meeting_id, {"event": "transcript_processed", "data": result})
    return {"accepted": True, "segment_key": key, "data": result}


async def paged_collection(collection, meeting_id: str, limit: int, offset: int):
    cursor = collection.find({"meeting_id": meeting_id}, {"segment_key": 0}).sort("timestamp", DESCENDING).skip(offset).limit(limit)
    return [public_document(item) async for item in cursor]


@app.get("/api/meetings/{meeting_id}/transcripts")
async def get_transcripts(meeting_id: str, limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)):
    return await paged_collection(app.state.db.transcripts, meeting_id, limit, offset)


@app.get("/api/meetings/{meeting_id}/actions")
async def get_actions(meeting_id: str, status: str | None = None, limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)):
    query = {"meeting_id": meeting_id}
    if status:
        query["status"] = status
    cursor = app.state.db.action_items.find(query, {"segment_key": 0}).sort("timestamp", DESCENDING).skip(offset).limit(limit)
    return [public_document(item) async for item in cursor]


@app.patch("/api/meetings/{meeting_id}/actions/{action_id}")
async def update_action(meeting_id: str, action_id: str, changes: dict[str, Any]):
    allowed = {"status", "responsible_person", "deadline_text", "deadline_normalized", "action"}
    if not changes or set(changes) - allowed:
        raise HTTPException(status_code=422, detail=f"allowed fields: {', '.join(sorted(allowed))}")
    if "status" in changes and (not isinstance(changes["status"], str) or not changes["status"].strip()):
        raise HTTPException(status_code=422, detail="status must be a non-empty string")
    if "deadline_normalized" in changes and changes["deadline_normalized"] is not None:
        try:
            changes["deadline_normalized"] = date.fromisoformat(changes["deadline_normalized"])
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail="deadline_normalized must be YYYY-MM-DD") from None
    changes["updated_at"] = datetime.now(UTC)
    try:
        object_id = ObjectId(action_id)
    except Exception:
        raise HTTPException(status_code=404, detail="action item not found") from None
    updated = await app.state.db.action_items.find_one_and_update(
        {"_id": object_id, "meeting_id": meeting_id}, {"$set": changes}, return_document=ReturnDocument.AFTER
    )
    if not updated:
        raise HTTPException(status_code=404, detail="action item not found")
    return public_document(updated)


@app.get("/api/meetings/{meeting_id}/decisions")
async def get_decisions(meeting_id: str, limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)):
    return await paged_collection(app.state.db.decisions, meeting_id, limit, offset)

@app.get("/api/meetings/{meeting_id}/result")
async def get_meeting_result(meeting_id: str):
    meeting = await app.state.db.meetings.find_one(
        {"meeting_id": meeting_id}
    )

    if not meeting:
        raise HTTPException(
            status_code=404,
            detail="meeting not found",
        )

    transcript_count = await app.state.db.transcripts.count_documents(
        {"meeting_id": meeting_id}
    )

    action_count = await app.state.db.action_items.count_documents(
        {"meeting_id": meeting_id}
    )

    decision_count = await app.state.db.decisions.count_documents(
        {"meeting_id": meeting_id}
    )

    return {
        "meeting_id": meeting_id,
        "status": meeting.get(
            "status",
            "created",
        ),
        "transcript_count": transcript_count,
        "action_count": action_count,
        "decision_count": decision_count,
        "error": meeting.get("error"),
    }

@app.websocket("/ws/meetings/{meeting_id}")
async def meeting_stream(socket: WebSocket, meeting_id: str):
    if not await app.state.db.meetings.find_one({"meeting_id": meeting_id}, {"_id": 1}):
        await socket.close(code=4404, reason="meeting not found")
        return
    await sockets.connect(meeting_id, socket)
    try:
        while True:
            # Client messages are ignored; receiving keeps the connection lifecycle observable.
            await socket.receive_text()
    except WebSocketDisconnect:
        await sockets.disconnect(meeting_id, socket)

