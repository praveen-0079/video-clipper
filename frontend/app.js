const API = 'http://localhost:8000';

// Elements
const cameraPreview      = document.getElementById('camera-preview');
const recordedPreview    = document.getElementById('recorded-preview');
const startBtn           = document.getElementById('start-btn');
const stopBtn            = document.getElementById('stop-btn');
const timerEl            = document.getElementById('timer');
const cutBtn             = document.getElementById('cut-btn');
const addRowBtn          = document.getElementById('add-row-btn');
const statusMsg          = document.getElementById('status-msg');
const clipsBody          = document.getElementById('clips-body');
const currentTimeDisplay = document.getElementById('current-time-display');
const progressContainer  = document.getElementById('progress-container');
const progressBar        = document.getElementById('progress-bar');
const progressText       = document.getElementById('progress-text');

let mediaRecorder, stream, recordedBlob;
let timerInterval, seconds = 0;
let uploadedVideoName = null;
let pollingInterval   = null;

// ── Camera Start ──────────────────────────────────────────
window.addEventListener('load', async () => {
    try {
        stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true
        });
        cameraPreview.srcObject = stream;
        startBtn.disabled = false;
        console.log('Camera ready!');
    } catch (err) {
        console.error('Camera Error:', err.name, err.message);
        alert('Camera Error: ' + err.name + '\n' + err.message);
    }
});

// ── Start Recording ───────────────────────────────────────
startBtn.addEventListener('click', () => {
    const chunks = [];

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';

    console.log('Recording start with mimeType:', mimeType);

    mediaRecorder = new MediaRecorder(stream, { mimeType });

    mediaRecorder.ondataavailable = e => {
        if (e.data.size > 0) {
            chunks.push(e.data);
            console.log('Chunk received:', e.data.size);
        }
    };

    mediaRecorder.onstop = async () => {
        console.log('Recording stopped. Chunks:', chunks.length);

        recordedBlob = new Blob(chunks, { type: 'video/webm' });
        console.log('Blob size:', recordedBlob.size);

        const videoURL = URL.createObjectURL(recordedBlob);
        recordedPreview.src = videoURL;
        recordedPreview.load();

        // Clip section dikhao
        const clipSection = document.getElementById('clip-section');
        clipSection.classList.remove('hidden');
        clipSection.scrollIntoView({ behavior: 'smooth' });

        // Upload karo
        await uploadVideo(recordedBlob);
    };

    mediaRecorder.start(1000);
    console.log('MediaRecorder state:', mediaRecorder.state);

    startBtn.disabled = true;
    stopBtn.disabled  = false;

    // Timer
    seconds = 0;
    timerInterval = setInterval(() => {
        seconds++;
        const m = String(Math.floor(seconds / 60)).padStart(2, '0');
        const s = String(seconds % 60).padStart(2, '0');
        timerEl.textContent = `${m}:${s}`;
    }, 1000);
});

// ── Stop Recording ────────────────────────────────────────
stopBtn.addEventListener('click', () => {
    console.log('Stop clicked. MediaRecorder state:', mediaRecorder.state);
    mediaRecorder.stop();
    stopBtn.disabled  = true;
    startBtn.disabled = false;
    clearInterval(timerInterval);
    // Stream band mat karo — onstop mein hoga
});

// ── Upload Video ──────────────────────────────────────────
async function uploadVideo(blob) {
    showStatus('📤 Video upload ho rahi hai...', 'loading');
    try {
        const formData = new FormData();
        formData.append('file', blob, 'recorded_video.webm');

        const res  = await fetch(`${API}/upload-video`, {
            method: 'POST',
            body  : formData
        });
        const data = await res.json();
        uploadedVideoName = data.filename;
        console.log('Uploaded:', uploadedVideoName);
        showStatus('✅ Upload ho gayi! Ab timestamps add karo.', 'success');
    } catch (err) {
        console.error('Upload error:', err);
        showStatus('❌ Upload fail: ' + err.message, 'error');
    }
}

// ── Current Time ──────────────────────────────────────────
recordedPreview.addEventListener('timeupdate', () => {
    currentTimeDisplay.textContent =
        `⏱ Current Time: ${recordedPreview.currentTime.toFixed(2)} seconds`;
});

// ── Add Timestamp Row ─────────────────────────────────────
addRowBtn.addEventListener('click', () => {
    const container = document.getElementById('timestamps-container');
    const row = document.createElement('div');
    row.className = 'timestamp-row';
    row.innerHTML = `
        <input type="number" placeholder="Start (sec)" class="start-time" step="0.1" min="0">
        <input type="number" placeholder="End (sec)"   class="end-time"   step="0.1" min="0">
        <input type="text"   placeholder="Clip Name"   class="clip-name">
        <button class="btn red remove-row">✕</button>
    `;
    container.appendChild(row);
});

// ── Remove Row ────────────────────────────────────────────
document.getElementById('timestamps-container').addEventListener('click', e => {
    if (e.target.classList.contains('remove-row')) {
        const rows = document.querySelectorAll('.timestamp-row');
        if (rows.length > 1) {
            e.target.parentElement.remove();
        } else {
            showStatus('Kam se kam ek row zaroori hai!', 'error');
        }
    }
});

// ── Cut Clips ─────────────────────────────────────────────
cutBtn.addEventListener('click', async () => {
    if (!uploadedVideoName) {
        showStatus('❌ Pehle video record karo!', 'error');
        return;
    }

    const rows       = document.querySelectorAll('.timestamp-row');
    const timestamps = [];

    for (const row of rows) {
        const start = parseFloat(row.querySelector('.start-time').value);
        const end   = parseFloat(row.querySelector('.end-time').value);
        const name  = row.querySelector('.clip-name').value.trim();

        if (isNaN(start) || isNaN(end)) {
            showStatus('❌ Start aur End time bharo!', 'error');
            return;
        }
        if (end <= start) {
            showStatus('❌ End time, Start se zyada honi chahiye!', 'error');
            return;
        }
        timestamps.push({
            start_time: start,
            end_time  : end,
            clip_name : name || `clip_${Date.now()}`
        });
    }

    cutBtn.disabled = true;
    showStatus('⏳ Request bhej rahi hai...', 'loading');
    progressContainer.classList.remove('hidden');

    try {
        const res  = await fetch(`${API}/cut-clips`, {
            method : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body   : JSON.stringify({
                video_name: uploadedVideoName,
                timestamps: timestamps
            })
        });
        const data = await res.json();

        if (data.task_id) {
            showStatus('⚙️ Background mein clips ban rahi hain...', 'loading');
            startPolling(data.task_id, timestamps.length);
        } else {
            showStatus('❌ Task shuru nahi hua', 'error');
            cutBtn.disabled = false;
        }
    } catch (err) {
        showStatus('❌ Error: ' + err.message, 'error');
        cutBtn.disabled = false;
    }
});

// ── Polling ───────────────────────────────────────────────
function startPolling(taskId, totalClips) {
    if (pollingInterval) clearInterval(pollingInterval);

    pollingInterval = setInterval(async () => {
        try {
            const res  = await fetch(`${API}/task-status/${taskId}`);
            const data = await res.json();

            if (data.status === 'pending') {
                showStatus('⏳ Queue mein hai...', 'loading');
                updateProgress(0, totalClips);
            }
            else if (data.status === 'processing') {
                const curr = data.progress?.current || 0;
                const tot  = data.progress?.total   || totalClips;
                showStatus(`⚙️ ${data.message}`, 'loading');
                updateProgress(curr, tot);
            }
            else if (data.status === 'done') {
                clearInterval(pollingInterval);
                updateProgress(totalClips, totalClips);
                showStatus(`✅ ${data.message}`, 'success');
                cutBtn.disabled = false;
                document.getElementById('dashboard-section').classList.remove('hidden');
                loadClips();
            }
            else if (data.status === 'error') {
                clearInterval(pollingInterval);
                showStatus('❌ Error: ' + data.message, 'error');
                cutBtn.disabled = false;
            }
        } catch (err) {
            console.error('Polling error:', err);
        }
    }, 2000);
}

// ── Progress Bar ──────────────────────────────────────────
function updateProgress(current, total) {
    const percent = total > 0 ? (current / total) * 100 : 0;
    progressBar.style.width  = `${percent}%`;
    progressText.textContent = `${current} / ${total} clips`;
}

// ── Load Clips ────────────────────────────────────────────
async function loadClips() {
    try {
        const res   = await fetch(`${API}/clips`);
        const clips = await res.json();
        clipsBody.innerHTML = '';

        if (clips.length === 0) {
            document.getElementById('no-clips').classList.remove('hidden');
            return;
        }
        document.getElementById('no-clips').classList.add('hidden');

        clips.forEach((clip, i) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${i + 1}</td>
                <td>${clip.clip_name}</td>
                <td>${clip.start_time}s</td>
                <td>${clip.end_time}s</td>
                <td>${parseFloat(clip.duration).toFixed(2)}s</td>
                <td>${new Date(clip.created_at).toLocaleString('en-IN')}</td>
                <td style="display:flex;gap:8px;">
                    <a href="${API}/download/${clip.id}" style="text-decoration:none;">
                        <button class="btn blue" style="padding:6px 12px;font-size:0.8rem;">⬇ Download</button>
                    </a>
                    <button class="btn red"
                            onclick="deleteClip(${clip.id}, this)"
                            style="padding:6px 12px;font-size:0.8rem;">🗑 Delete</button>
                </td>
            `;
            clipsBody.appendChild(tr);
        });
    } catch (err) {
        console.error('Clips load error:', err);
    }
}

// ── Delete Clip ───────────────────────────────────────────
async function deleteClip(clipId, btn) {
    if (!confirm('Clip delete karna chahte ho?')) return;
    btn.disabled = true;
    try {
        const res  = await fetch(`${API}/clips/${clipId}`, { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
            loadClips();
        } else {
            alert('Delete nahi hua: ' + data.detail);
            btn.disabled = false;
        }
    } catch (err) {
        alert('Error: ' + err.message);
        btn.disabled = false;
    }
}

// ── Status Helper ─────────────────────────────────────────
function showStatus(msg, type) {
    statusMsg.textContent = msg;
    statusMsg.className   = type;
}