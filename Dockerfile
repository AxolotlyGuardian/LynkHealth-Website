_# Dockerfile for LynkHealth-Website - Production Build
# This file provides explicit instructions to build and run the application,
# bypassing the inconsistent Nixpacks builder on Railway.

# --- Build Stage ---
# Use a full Node.js 20 image to build the application.
FROM node:20 AS builder

# Set the working directory
WORKDIR /app

# Copy package files and install dependencies
# This leverages Docker layer caching, so dependencies are only re-installed
# when package.json or package-lock.json changes.
COPY package*.json ./
RUN npm ci

# Copy the rest of the application source code
COPY . .

# Build the application
RUN npm run build

# --- Production Stage ---
# Use a smaller, more secure slim image for the final production container.
FROM node:20-slim

# Set the working directory
WORKDIR /app

# Set the environment to production
ENV NODE_ENV=production

# Copy dependencies from the builder stage
COPY --from=builder /app/node_modules ./node_modules

# Copy the built application from the builder stage
COPY --from=builder /app/dist ./dist

# Copy production package.json
COPY package.json . 

# Expose the port the app will run on (Railway will map this)
EXPOSE 5000

# The command to start the application
CMD ["npm", "run", "start"]
