import subprocess

def cut_video(input_path: str, start: float, end: float, output_path: str) -> bool:
    try:
        subprocess.run([
            'ffmpeg',
            '-ss', str(start),
            '-i', input_path,
            '-to', str(end - start),
            '-c', 'copy',
            '-avoid_negative_ts', '1',
            '-y',
            output_path
        ], check=True, capture_output=True)
        return True
    except subprocess.CalledProcessError as e:
        print(f"FFmpeg Error: {e.stderr.decode()}")
        return False