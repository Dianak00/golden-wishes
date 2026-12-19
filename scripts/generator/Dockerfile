FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pil ffmpeg fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY generate.py /app/generate.py
ENTRYPOINT ["python3", "/app/generate.py"]
