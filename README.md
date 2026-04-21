

**Author:** Jawad Uddin Khan  
**Date:** 21 Apr 2026  

# DentalScan AI - Engineering Challenge Starter Kit

Welcome to the DentalScan Engineering Challenge! This repository is a "lite" version of our production environment. Your goal is to enhance this codebase according to the requirements in the [Assignment PDF](../docs/assignment.md).

## 🚀 Getting Started

1. **Install Dependencies**:
   ```bash
   npm install
   ```
2. **Setup Database**:
   ```bash
   npx prisma generate
   ```
3. **Run Development Server**:
   ```bash
   npm run dev
   ```

## 🦷 The Tasks

### 1. Discovery (Explore First)
Visit [https://www.dentalscan.us/](https://www.dentalscan.us/) to understand the core product. Experience how we take different angles of images and how they are processed.

### 2. Frontend: Scan Enhancement
Improve `src/components/ScanningFlow.tsx`. 
- **Goal**: Implement a "Mouth Guide" overlay that helps users center their face correctly.
- **Bonus**: Add real-time visual feedback based on the simulated `guardrail` state.

### 3. Backend: Notifications
Work on `src/app/api/notify/route.ts`.
- **Goal**: Implement a trigger that records a `Notification` in the database when a scan is finalized.

### 4. Full-Stack: Messaging
Implement a messaging sidebar on the result page.
- **Goal**: Allow clinicians and patients to communicate.
- **Models**: See `prisma/schema.prisma` for `Thread` and `Message`.

## 📝 Submission
- Ensure your code is clean and modular.
- Include a 2-minute Loom video demoing your changes.
- Email your repo link to `rachana@dentalscan.us`.

**Happy Coding!**

## Overview

The starter kit provided a basic DentalScan flow, and the current implementation now covers all three challenge areas: scan guidance, clinic notifications, and patient–clinic messaging. The system is functional end-to-end and demonstrates the intended product flow from scan capture to clinic follow-up. However, some parts are still demo-oriented and should be upgraded before production deployment.

---

## What the Current System Is Doing

### 1. Scan Capture Flow
The original boilerplate had a simple camera capture flow. The current implementation improves this by adding:

- a visual guidance overlay
- stability and brightness checks
- face detection using MediaPipe Face Landmarker
- capture gating based on alignment/readiness

This makes the scan process more guided than the original starter kit, especially for the five required views: **Front, Left, Right, Upper, Lower**.

### 2. Image Storage
The current system captures images in the browser using `canvas.toDataURL(...)` and stores them as **base64 blobs**. These images are:

- saved in the database inside `Scan.images` as a JSON string
- optionally cached in `sessionStorage` for quick preview rendering

This works for the assessment/demo because it keeps the system self-contained and easy to inspect.

### 3. Notifications
The current backend now includes a **Notification** model and a “Scan Completed” trigger. When a scan is submitted:

- a notification record is created in the database
- SMS dispatch is triggered asynchronously
- the upload response is not blocked by the notification flow

This is a strong improvement over the original boilerplate because notification state is now persistent and trackable.

### 4. Messaging
The current system also adds a patient–clinic messaging flow with:

- a Quick Message sidebar on the results page
- Prisma-backed `Thread` and `Message` tables
- optimistic UI
- retry handling for failed sends
- real-time updates using **SSE**, with fallback polling

This is a meaningful upgrade from the starter kit because it turns the results page into an active communication surface instead of a static confirmation screen.

---

## What Is Good About the Current Implementation

- The full scan → notify → message flow is now connected
- Backend state is persisted properly for notifications and messaging
- Messaging feels responsive because of optimistic UI
- SSE is better than frequent polling for live updates
- Face detection and readiness checks improve scan quality compared to the boilerplate
- The code follows the product intent of reducing friction between patient and clinic

---

## Current Limitations

### 1. Base64 Image Storage Is Not Production-Friendly
Although storing base64 in the DB works for the challenge, it is not ideal long term because:

- it increases storage size
- database rows become heavy
- retrieval becomes slower as usage grows
- it does not scale well for many scans

### 2. Capture Quality Can Still Improve
The system now has face detection and motion checks, but image quality is still not fully standardized. Edge cases like blur, weak lighting, or imperfect upper/lower framing can still pass.

### 3. Upper and Lower Views Remain the Hardest
These views are the most difficult for users because they require both mouth positioning and head tilt. More specialized guidance is still needed.

### 4. Mobile Camera Handling Needs Hardening
Real devices introduce issues such as:

- iOS tab backgrounding pausing the camera
- orientation changes resetting the stream
- autofocus blur on close-up shots
- low-light grain reducing image quality

### 5. Notification Reliability Is Still Basic
SMS dispatch is asynchronous, which is correct, but production systems also need delivery tracking and retry handling.

---

## Future Upgrades for Production Readiness

### 1. Replace Base64 DB Storage with Object Storage
The biggest production upgrade should be:

- upload images to **S3/object storage**
- store only image URLs/keys in the database
- use pre-signed upload URLs from the backend

This would reduce DB load and make scan storage scalable.

### 2. Strengthen Capture Quality Gating
Before allowing capture, the app should enforce:

- face detected
- face aligned for the required angle
- stable for a minimum time window
- minimum brightness level
- mouth open validation for upper/lower views
- optional blur detection

### 3. Improve Angle-Specific Guidance
Use different guidance logic for each of the five views:

- front: centered face
- left/right: yaw/turn validation
- upper/lower: mouth landmark and arch alignment checks

### 4. Harden Mobile Camera Lifecycle
Add support for:

- `visibilitychange` handling
- stream recovery after interruptions
- orientation-safe state handling
- clearer recovery messages if camera access fails mid-scan

### 5. Make Notifications More Reliable
Upgrade the notification system by adding:

- delivery status (`pending`, `sent`, `failed`)
- retry mechanism
- queue/background worker for dispatch

### 6. Expand Messaging for Production
The messaging system is already strong for the assessment, but production readiness would benefit from:

- read receipts
- typing indicators
- clinic-side notification badges
- stronger deduplication and reconnection handling
