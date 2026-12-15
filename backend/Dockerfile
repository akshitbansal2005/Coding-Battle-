FROM node:20-slim

# Install Python 3 for executing Python submissions in the arena
RUN apt-get update && apt-get install -y --no-install-recommends python3 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY . .

EXPOSE 5000

CMD ["npm", "start"]
