FROM node:22-alpine AS web
WORKDIR /src/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/run.py ./run.py
COPY --from=web /src/frontend/dist ./static
RUN mkdir -p /app/data
ENV DATA_DIR=/app/data STATIC_DIR=/app/static APP_HOST=0.0.0.0 APP_PORT=9180
EXPOSE 9180
CMD ["python", "run.py"]
