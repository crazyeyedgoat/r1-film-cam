FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY filmlab ./filmlab
ENV FILMLAB_DATA=/data
VOLUME /data
EXPOSE 8090
CMD ["uvicorn", "filmlab.app:app", "--host", "0.0.0.0", "--port", "8090"]
