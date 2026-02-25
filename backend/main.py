import os
import uuid
from fastapi import FastAPI, UploadFile, File, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import aiofiles
from pydantic import BaseModel
from typing import List
from celery.result import AsyncResult

from database import engine, get_db, Base
from models import Clip
from celery_worker import celery, process_clips_task

app = FastAPI(title="Video Clipper API")

# CORS setup
app.add_middleware(
    CORSMiddleware,
    allow_origins  = ["*"],
    allow_methods  = ["*"],
    allow_headers  = ["*"],
)

UPLOAD_DIR = "../uploads"
CLIPS_DIR  = "../clips"
os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(CLIPS_DIR,  exist_ok=True)

# ─── Startup — DB Tables Banao ──────────────────────────
@app.on_event("startup")
async def startup():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

# ─── Pydantic Models ─────────────────────────────────────
class TimestampItem(BaseModel):
    start_time : float
    end_time   : float
    clip_name  : str

class CutRequest(BaseModel):
    video_name : str
    timestamps : List[TimestampItem]

# ─── 1. Video Upload ─────────────────────────────────────
@app.post("/upload-video")
async def upload_video(file: UploadFile = File(...)):
    filename = f"{uuid.uuid4()}.webm"
    filepath = os.path.join(UPLOAD_DIR, filename)

    async with aiofiles.open(filepath, 'wb') as f:
        content = await file.read()
        await f.write(content)

    return {
        "filename": filename,
        "message" : "Video upload ho gayi"
    }

# ─── 2. Cut Clips — Celery Task Shuru Karo ──────────────
@app.post("/cut-clips")
async def cut_clips(req: CutRequest):
    input_path = os.path.join(UPLOAD_DIR, req.video_name)

    if not os.path.exists(input_path):
        raise HTTPException(status_code=404, detail="Video nahi mili")

    if not req.timestamps:
        raise HTTPException(status_code=400, detail="Timestamps dalo")

    # Celery task background mein shuru karo
    task = process_clips_task.delay(
        video_name = req.video_name,
        timestamps = [ts.dict() for ts in req.timestamps]
    )

    # Turant task_id return karo — wait mat karo
    return {
        "task_id": task.id,
        "message": "Clips background mein ban rahi hain"
    }

# ─── 3. Task Status Check ────────────────────────────────
@app.get("/task-status/{task_id}")
async def task_status(task_id: str, db: AsyncSession = Depends(get_db)):
    task = AsyncResult(task_id, app=celery)

    # Task abhi queue mein hai
    if task.state == 'PENDING':
        return {
            "status"  : "pending",
            "message" : "Task queue mein hai...",
            "progress": {"current": 0, "total": 0}
        }

    # Task chal raha hai — progress dikhao
    elif task.state == 'PROGRESS':
        meta = task.info or {}
        return {
            "status"  : "processing",
            "message" : meta.get('message', 'Processing...'),
            "progress": {
                "current": meta.get('current', 0),
                "total"  : meta.get('total', 0)
            }
        }

    # Task complete — database mein save karo
    elif task.state == 'SUCCESS':
        result = task.result

        # Sirf ek baar save karo — duplicate check
        for clip_data in result['results']:
            if clip_data['status'] == 'success':

                # Check karo pehle se save toh nahi
                existing = await db.execute(
                    select(Clip).where(Clip.file_path == clip_data['file_path'])
                )
                if not existing.scalar_one_or_none():
                    clip = Clip(
                        video_name = clip_data['video_name'],
                        clip_name  = clip_data['clip_name'],
                        start_time = clip_data['start_time'],
                        end_time   = clip_data['end_time'],
                        duration   = clip_data['duration'],
                        file_path  = clip_data['file_path']
                    )
                    db.add(clip)

        await db.commit()

        return {
            "status" : "done",
            "message": f"{result['success']} clips ready hain!",
            "total"  : result['total'],
            "success": result['success']
        }

    # Task fail ho gaya
    elif task.state == 'FAILURE':
        return {
            "status" : "error",
            "message": str(task.info)
        }

    else:
        return {"status": task.state, "message": "Unknown state"}

# ─── 4. Saari Clips Get Karo ─────────────────────────────
@app.get("/clips")
async def get_clips(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Clip).order_by(Clip.created_at.desc())
    )
    clips = result.scalars().all()

    return [
        {
            "id"        : c.id,
            "clip_name" : c.clip_name,
            "start_time": c.start_time,
            "end_time"  : c.end_time,
            "duration"  : c.duration,
            "created_at": str(c.created_at)
        }
        for c in clips
    ]

# ─── 5. Clip Download ────────────────────────────────────
@app.get("/download/{clip_id}")
async def download_clip(clip_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Clip).where(Clip.id == clip_id)
    )
    clip = result.scalar_one_or_none()

    if not clip:
        raise HTTPException(status_code=404, detail="Clip nahi mili")

    if not os.path.exists(clip.file_path):
        raise HTTPException(status_code=404, detail="File system mein clip nahi hai")

    return FileResponse(
        clip.file_path,
        media_type = "video/webm",
        filename   = f"{clip.clip_name}.webm"
    )

# ─── 6. Clip Delete ──────────────────────────────────────
@app.delete("/clips/{clip_id}")
async def delete_clip(clip_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Clip).where(Clip.id == clip_id)
    )
    clip = result.scalar_one_or_none()

    if not clip:
        raise HTTPException(status_code=404, detail="Clip nahi mili")

    # File bhi delete karo
    if os.path.exists(clip.file_path):
        os.remove(clip.file_path)

    await db.delete(clip)
    await db.commit()

    return {"message": "Clip delete ho gayi"}