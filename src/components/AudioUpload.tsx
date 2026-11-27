"use client";

import { useRef } from "react";

interface Props {
  meetingId: string;
  file: File | null;
  uploading: boolean;
  disabled: boolean;
  onSelect: (file: File | null) => void;
  onUpload: () => void;
  onNewMeeting: () => void;
}

export default function AudioUpload({
  meetingId,
  file,
  uploading,
  disabled,
  onSelect,
  onUpload,
  onNewMeeting,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Audio input</span>
        <span className="card-meta">WAV processing</span>
      </div>

      <div className="card-body">
        <div className="upload-zone">
          <strong>Upload a meeting recording</strong>
          <div className="card-meta" style={{ marginTop: 5 }}>
            Select the WAV file produced by your meeting pipeline.
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".wav,audio/wav"
            disabled={disabled || uploading}
            onChange={(event) =>
              onSelect(event.target.files?.[0] ?? null)
            }
          />

          {file && (
            <div className="file-name">
              Selected: <strong>{file.name}</strong>
            </div>
          )}

          <div className="button-row">
            <button
              className="btn"
              type="button"
              disabled={disabled || uploading}
              onClick={() => inputRef.current?.click()}
            >
              Choose WAV
            </button>

            <button
              className="btn btn-primary"
              type="button"
              disabled={!file || disabled || uploading}
              onClick={onUpload}
            >
              {uploading ? "Uploading..." : "Upload & Process"}
            </button>

            <button
              className="btn"
              type="button"
              disabled={uploading}
              onClick={onNewMeeting}
            >
              New Meeting
            </button>
          </div>

          {!meetingId && file && (
            <div className="card-meta" role="status" style={{ marginTop: 10 }}>
              Uploading will create a meeting automatically if one is not ready yet.
            </div>
          )}
        </div>

        {meetingId && (
          <div style={{ marginTop: 13 }}>
            <div className="card-meta">Meeting ID</div>
            <div className="meeting-id">{meetingId}</div>
          </div>
        )}
      </div>
    </div>
  );
}
