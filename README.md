# Real-Time Driver GPS Tracking System

A working prototype of a real-time chauffeur driver GPS tracking and dispatch monitoring system built with Express.js, Socket.IO, PostgreSQL, Next.js, and Leaflet.

> **Work in progress:** This repository is being built incrementally. Full documentation, architecture diagrams, API reference, scalability analysis, and screenshots will be added in the final documentation commit.

## Repository Layout

- `apps/backend` — Express 5 + TypeScript REST API & Socket.IO real-time broadcast server
- `apps/frontend` — Next.js 16 + React 19 + Tailwind CSS v4 + Leaflet driver and dispatch web UI
- `docker-compose.yml` — PostgreSQL 16 local database container (`gps_tracking` and `gps_tracking_test`)

## Local Development

PostgreSQL runs in Docker; the backend and frontend run directly on the host via `npm run dev` for fast hot-reload during development.
