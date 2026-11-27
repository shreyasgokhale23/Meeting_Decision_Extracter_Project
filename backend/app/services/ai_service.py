import sys
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[3]
AI_ROOT = PROJECT_ROOT / "ai"

if str(AI_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_ROOT))

from transcription.audio_processor import process_audio


def _model_dump(value: Any) -> dict:
    """Convert a Pydantic model or dictionary to a dictionary."""
    if hasattr(value, "model_dump"):
        return value.model_dump(mode="python")

    if isinstance(value, dict):
        return value

    return {}


def _get_list(data: dict, *keys: str) -> list:
    """Get the first list found under the provided keys."""
    for key in keys:
        value = data.get(key)
        if isinstance(value, list):
            return value

    return []


def process_meeting_audio(
    audio_path: str,
    meeting_id: str,
) -> dict:
    """
    Run the existing AI/NLP audio pipeline.

    Audio:
        WAV file
          ↓
        Diart
          ↓
        Whisper
          ↓
        Speaker-aware transcript
          ↓
        NLP extraction

    Returns the complete AudioMeetingResult as a dictionary.
    """

    result = process_audio(
        audio_path=audio_path,
        meeting_id=meeting_id,
    )

    return _model_dump(result)


def extract_result_parts(result: dict) -> tuple[list, list, list]:
    """
    Extract transcript, action items and decisions from
    AudioMeetingResult while supporting the current AI schema.
    """

    transcripts = _get_list(
        result,
        "transcript",
        "transcripts",
        "turns",
    )

    actions = _get_list(
        result,
        "action_items",
        "actions",
    )

    decisions = _get_list(
        result,
        "decisions",
    )

    return transcripts, actions, decisions