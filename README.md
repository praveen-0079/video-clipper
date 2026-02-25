# 🎬 ClipForge — Video Clipper

A web-based application that lets you record a video directly from your browser and cut it into smaller clips based on timestamps. Clip metadata is saved in a SQL database, and all heavy video processing runs in the background using Celery and Redis.

---

## 📁 Project Structure

```
video-clipper/
│
├── backend/
│   ├── main.py              # FastAPI app — all API routes are here
│   ├── database.py          # SQLite async database connection
│   ├── models.py            # Database table definitions
│   ├── celery_worker.py     # Celery background tasks — FFmpeg video processing
│   ├── video_processor.py   # FFmpeg helper function
│   └── requirements.txt     # Python dependencies
│
├── frontend/
│   └── index.html           # Complete frontend — HTML, CSS, and JS in one file
│
├── uploads/                 # Recorded videos are saved here
└── clips/                   # Cut clips are saved here
```

---

## ⚙️ Tech Stack

| Layer | Technology | Why? |
|---|---|---|
| Frontend | HTML, CSS, JavaScript | Access camera from browser using WebRTC |
| Backend | FastAPI (Python) | Fast, async API framework |
| Video Processing | FFmpeg | Cuts video files accurately and quickly |
| Task Queue | Celery | Runs heavy video tasks in the background |
| Message Broker | Redis (Docker) | Communication between FastAPI and Celery |
| Database | SQLite (aiosqlite) | Stores clip metadata asynchronously |

---

## 🚀 Setup & Installation

### Step 1 — Install Prerequisites

**Python 3.10+**
```
Download from: https://python.org
```

**FFmpeg**
```bash
winget install ffmpeg
```

**Docker Desktop**
```
Download from: https://docker.com
```

**VS Code (Optional but recommended)**
```
Download from: https://code.visualstudio.com
```

---

### Step 2 — Clone or Download the Project

```bash
git clone <your-repo-url>
cd video-clipper
```

Or create the folders manually:
```bash
mkdir video-clipper
cd video-clipper
mkdir backend frontend uploads clips
```

---

### Step 3 — Set Up the Backend

```bash
cd backend
python -m venv venv

# Windows
venv\Scripts\activate

# Mac/Linux
source venv/bin/activate

pip install -r requirements.txt
```

**requirements.txt contents:**
```
fastapi
uvicorn
sqlalchemy
aiosqlite
celery
redis
python-multipart
aiofiles
pydantic
```

---

### Step 4 — Start Redis Using Docker

```bash
docker run -d -p 6379:6379 --name redis redis
```

Verify it is running:
```bash
docker ps
```

---

## ▶️ Running the Project

You need **3 separate terminals** running at the same time.

### Terminal 1 — FastAPI Backend
```bash
cd backend
venv\Scripts\activate
uvicorn main:app --reload --port 8000
```

### Terminal 2 — Celery Worker
```bash
cd backend
venv\Scripts\activate
celery -A celery_worker worker --loglevel=info --pool=solo
```

> **Important:** On Windows, always use the --pool=solo flag. Without it, Celery will not work correctly.

### Terminal 3 — Frontend
Open frontend/index.html in VS Code and click **Go Live** using the Live Server extension.

Then open your browser and go to:
```
http://localhost:5500/frontend/index.html
```

---

## 📖 How to Use

1. **Step 1 — Record** — Allow camera permission in the browser, click Start Recording, record your video, then click Stop Recording.

2. **Step 2 — Timestamps** — Watch the recorded video preview, note the start and end times for each clip, fill in the timestamp form, give each clip a name, then click Cut Clips.

3. **Step 3 — Clips** — All your clips appear in the dashboard. You can download or delete any clip from here.

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | /upload-video | Upload a recorded video file |
| POST | /cut-clips | Start a background Celery task to cut clips |
| GET | /task-status/{task_id} | Check the progress of a running task |
| GET | /clips | Get a list of all saved clips |
| GET | /download/{clip_id} | Download a specific clip |
| DELETE | /clips/{clip_id} | Delete a specific clip |

You can explore and test all endpoints interactively at:
```
http://localhost:8000/docs
```

---

## 🏗️ System Architecture

```
Browser (WebRTC)
      ↓  Records video
FastAPI Backend
      ↓  Sends task to queue
Redis (Message Broker)
      ↓  Picks up task
Celery Worker
      ↓  Runs FFmpeg
clips/ folder  +  SQLite Database
      ↓  Returns response
Browser Dashboard
```

### Background Processing Flow

```
User clicks "Cut Clips"
        ↓
FastAPI immediately returns a task_id (no waiting)
        ↓
Celery Worker processes the video using FFmpeg in the background
        ↓
Frontend checks task status every 2 seconds (Polling)
        ↓
Task completes — Dashboard updates with new clips
```

---

## ⚡ Performance Features

- **Async FastAPI** — handles multiple requests at the same time without blocking
- **FFmpeg -c copy flag** — skips re-encoding, making cuts extremely fast
- **Celery Background Tasks** — video processing does not freeze or slow down the UI
- **SQLite with Async Driver** — non-blocking database queries
- **Metadata-only Database** — actual video files stay on disk, only clip info is stored in the database

---

## 🗄️ Database Schema

```sql
CREATE TABLE clips (
    id         INTEGER PRIMARY KEY,
    video_name VARCHAR(255),
    clip_name  VARCHAR(255),
    start_time FLOAT,
    end_time   FLOAT,
    duration   FLOAT,
    file_path  VARCHAR(500),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## ❗ Troubleshooting

| Problem | Solution |
|---|---|
| Camera shows black screen | Allow camera permission in your browser settings |
| redis-server not found | Open Docker Desktop first, then run the docker run command |
| celery not recognized | Make sure you have activated the virtual environment first |
| FFmpeg error in Celery | Run winget install ffmpeg, then restart the terminal |
| Task stays pending forever | Make sure the Celery worker terminal is running |
| CORS error in browser | Make sure the backend is running on http://localhost:8000 |

---

## 👨‍💻 Built With

- Python + FastAPI
- Celery + Redis
- FFmpeg
- WebRTC (MediaRecorder API)
- SQLite