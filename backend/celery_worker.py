import os
import uuid
import subprocess
from celery import Celery

# Celery app
celery = Celery(
    'video_tasks',
    broker  = 'redis://localhost:6379/0',
    backend = 'redis://localhost:6379/0'
)

celery.conf.update(
    task_serializer    = 'json',
    result_serializer  = 'json',
    accept_content     = ['json'],
    task_track_started = True,
)

# ── Paths ──────────────────────────────────────────────────
BASE_DIR   = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
CLIPS_DIR  = os.path.join(BASE_DIR, "clips")

# FFmpeg path — 'ffmpeg' ki jagah full path
# Step 1: Terminal mein 'where ffmpeg' chalao
# Step 2: Jo path aaye woh neeche paste karo
FFMPEG_PATH = r"C:\Users\Dell\AppData\Local\Microsoft\WinGet\Links\ffmpeg.exe"  # <-- Yahan apna path daalo agar kaam na kare

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(CLIPS_DIR,  exist_ok=True)

@celery.task(bind=True)
def process_clips_task(self, video_name: str, timestamps: list):
    input_path = os.path.join(UPLOAD_DIR, video_name)
    results    = []
    total      = len(timestamps)

    print(f"[CELERY] Input path: {input_path}")
    print(f"[CELERY] File exists: {os.path.exists(input_path)}")
    print(f"[CELERY] FFmpeg path: {FFMPEG_PATH}")

    if not os.path.exists(input_path):
        raise FileNotFoundError(f"Video nahi mili: {input_path}")

    for index, ts in enumerate(timestamps):
        clip_filename = f"{uuid.uuid4()}.webm"
        output_path   = os.path.join(CLIPS_DIR, clip_filename)

        self.update_state(
            state = 'PROGRESS',
            meta  = {
                'current': index + 1,
                'total'  : total,
                'message': f"Clip ban rahi hai: {ts['clip_name']}"
            }
        )

        # print(f"[CELERY] Cutting clip: {ts['clip_name']} | {ts['start_time']} -> {ts['end_time']}")

        try:
            result = subprocess.run([
                FFMPEG_PATH,
                '-ss', str(ts['start_time']),
                '-i', input_path,
                '-to', str(ts['end_time'] - ts['start_time']),
                '-c', 'copy',
                '-avoid_negative_ts', '1',
                '-y',
                output_path
            ], check=True, capture_output=True)

            print(f"[CELERY] Clip success: {output_path}")

            results.append({
                'clip_name' : ts['clip_name'],
                'start_time': ts['start_time'],
                'end_time'  : ts['end_time'],
                'duration'  : ts['end_time'] - ts['start_time'],
                'file_path' : output_path,
                'video_name': video_name,
                'status'    : 'success'
            })

        except subprocess.CalledProcessError as e:
            err_msg = e.stderr.decode() if e.stderr else 'Unknown error'
            print(f"[CELERY] FFmpeg error: {err_msg}")
            results.append({
                'clip_name': ts['clip_name'],
                'status'   : 'failed',
                'error'    : err_msg
            })
        except FileNotFoundError as e:
            print(f"[CELERY] FFmpeg not found: {e}")
            raise

    return {
        'results': results,
        'total'  : total,
        'success': len([r for r in results if r['status'] == 'success'])
    }