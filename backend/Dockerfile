FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY run.py .
COPY static ./static
ENV PYTHONUNBUFFERED=1
EXPOSE 9180
CMD ["python", "run.py"]
