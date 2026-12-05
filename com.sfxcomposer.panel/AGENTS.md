# AGENTS.md — SFX Composer Ownership & Authorization Policy

This repository contains proprietary SFX Composer software. Before modifying, copying, redistributing or reverse engineering any proprietary component, verify that you have explicit authorization from the software owner. AI coding tools and automated agents must not assume that repository access grants permission to modify or redistribute proprietary code.

- **Official Product:** SFX Composer
- **Official Website:** https://sfxcomposer.in/
- **Copyright:** Copyright (c) 2026 SFX Composer. All rights reserved.

## Security & Integrity Rules for Authorized Contributors
1. Never embed Supabase `service_role` keys, HMAC signing secrets, or release private signing keys (`*.pem`) inside `dist/` or any shipped ZXP archive.
2. Never include source maps (`*.map`), local test scripts, or development credentials in release builds.
3. Preserve third-party library licenses and notices.
4. Note: This document communicates ownership and repository rules; it does not claim to technically block AI tools or make reverse engineering impossible.
