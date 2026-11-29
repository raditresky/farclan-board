# FARCLAN Pixel Worlds - Monochrome Minimalist Design System

## Source Direction
Derived from user's provided Stitch UI design (`stitch_pixel_worlds_clan_leaderboard/monochrome_minimalist/DESIGN.md`) merged with official FARCLAN crest identity.

## Purpose
An authoritative, high-craft mobile clan leaderboard and admin ledger for Pixel Worlds. It replaces clutter with sharp monochrome minimalism, pill-based filters, clear tactile steppers, and unmistakable kick-warning deficit cards.

## Antislop Dials
- **ENERGY**: 2 (Balanced - calm monochrome background with sharp high-contrast cards, pill chips, and crisp black badges)
- **RHYTHM**: 2 (Clean vertical roster rhythm, distinct top-ranked badges, audit alert cards, modal bottom-sheets)
- **MOTION**: 1 (Fast, tactile interactions, smooth sheet opens, zero artificial floating animations)

## Color Palette (Monochrome Minimalist)
- **Background (`--bg-surface`)**: `#f9f9fb` (Clean minimalist warm light surface)
- **Surface Container Lowest (`--surface-lowest`)**: `#ffffff` (Elevated card panels)
- **Surface Container Low (`--surface-low`)**: `#f3f3f5` (Nested stat modules & search bar)
- **Surface Container High (`--surface-high`)**: `#e8e8ea` (Inactive pills & outlines)
- **Surface Container Highest (`--surface-highest`)**: `#e2e2e4` (Dividers & borders)
- **On Surface / Primary Text (`--text-primary`)**: `#1a1c1d` (Deep charcoal obsidian)
- **Secondary / Subdued Text (`--text-secondary`)**: `#5e5e63` (Neutral steel grey)
- **Primary Accent (`--primary`)**: `#000000` (Pitch black pill buttons & active states)
- **On Primary (`--on-primary`)**: `#ffffff`
- **Error / Deficit Warning (`--error`)**: `#ba1a1a` (High-contrast kick warning crimson)
- **Error Container (`--error-container`)**: `#ffdad6` (Deficit callout background)

## Typography
- **Primary Font Family**: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif
- **Font Weights**: 400 (Body), 500/600 (Labels & Chips), 700/800 (Headings, IGN & Ranks)
- **Numbers & Stats**: Clean tabular numerals for EXP, Gems, and Spin counts.

## Key Components from Stitch Reference
1. **Header**: Fixed top with safe area, Farclan crest logo, Clan name & rank tier chip, quick Admin toggle.
2. **Hero Header**: "Season 14 Standings" subtext + "Leaderboard" bold heading.
3. **Pill Search & Carousel Filters**: All-Time, Weekly War, Officers & Veterans, Rookies, and Needs Audit chips.
4. **Member Cards**:
   - Circular rank position badge (#01, #02, etc.).
   - IGN + Verified badge + Rank Pill (Leader, Co-Leader, Elder, Veteran, Member, Rookie).
   - Right-aligned EXP & Gems readout.
   - Nested Spin Tracker module with progress bar & available/used spin count.
   - For deficit members (Weekly tab): prominent "Kick Warning" pill + deficit explanation.
5. **Admin Modal**: Full edit suite with rank pill selector, spin stepper adjustment (+/-), lifetime totals, and weekly audit counters.
