# AUDIT.md

Author: Jawad Uddin Khan  
Date: 21 Apr 2026  

## Overview

I completed the full 5-angle DentalScan flow (Front, Left, Right, Upper, Lower) as a user. The overall experience is simple, intuitive, and clearly communicates the value of remote dental scanning. However, there are key UX and technical gaps that impact scan quality and reliability.

## Key UX Issues

### 1. Lack of Precise Framing Guidance
The current interface relies on text instructions (e.g., “look straight”), which are too ambiguous on mobile devices. There is no strong visual reference to guide positioning, resulting in inconsistent framing across users.

### 2. No Enforced Quality Gating
The capture button is always enabled, even when:
- the camera is unstable
- lighting is poor
- the face is partially visible

This allows low-quality images to be submitted, reducing the effectiveness of downstream AI analysis.

### 3. Upper and Lower Views Are High Friction
These angles require head tilt and mouth positioning simultaneously. The current UI uses a single generic guide, which is insufficient for these complex views. This leads to higher error rates and retakes.

## Technical Risks

### 1. Mobile Camera Behavior
- iOS Safari pauses camera streams when the tab is backgrounded
- Android devices may reset streams on orientation change
- Autofocus instability can introduce blur
- Low-light conditions increase noise

Without validation checks, these issues directly affect scan quality.

### 2. Lack of Input Standardization
There is no mechanism to ensure consistent capture conditions across users. Variability in distance, angle, and lighting leads to inconsistent data quality, which impacts AI performance.

## Recommendation

The primary improvement area is enforcing **high-quality input at capture time**.

This can be achieved by:
- adding a centered visual guidance overlay
- implementing a readiness indicator (red, amber, green)
- validating stability, brightness, and face alignment before capture
- introducing angle-specific guidance for upper and lower views

## Summary

The product delivers a clear and low-friction user flow, but lacks strong input validation. Improving real-time guidance and enforcing capture quality will significantly enhance both user experience and AI reliability.

