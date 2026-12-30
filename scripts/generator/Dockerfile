FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pil ffmpeg fonts-dejavu-core fonts-dejavu-extra tesseract-ocr tesseract-ocr-eng && rm -rf /var/lib/apt/lists/*
RUN python3 -c "from PIL import ImageFont; ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf', 29); ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Italic.ttf', 29)"
COPY generate.py /app/generate.py
COPY photo_render.py /app/photo_render.py
ENTRYPOINT ["python3", "/app/generate.py"]
