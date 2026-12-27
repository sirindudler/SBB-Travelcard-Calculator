# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# ⚠️ CRITICAL RULES - READ FIRST ⚠️

## 🚫 GIT COMMIT RULES - MANDATORY 🚫
**NEVER mention Claude, AI, or add AI co-authorship in git commits**
- NO "Generated with Claude Code" 
- NO "Co-Authored-By: Claude"
- NO AI references of any kind
- Use clean, professional commit messages only
- This rule applies to ALL git operations without exception

## 📋 BEFORE ANY ACTION CHECKLIST
1. ✅ Have I read the Git Commit Rules above?
2. ✅ Am I about to perform a git operation? → Double-check no AI references
3. ✅ Have I reviewed the User Preferences section?
4. ✅ Have I checked the Development Commands section?

## Project Overview

This is a React-based Swiss Federal Railways subscription calculator that helps users compare different public transport subscription options in Switzerland. The application calculates the most cost-effective subscription based on user travel patterns and preferences.

## Key Architecture

### Core Components
- **App.tsx**: Main application component with the UI and state management of the calculator
- **calculationUtils.ts**: All fare calculations as pure functions - no React, and no texts for the user
- **pricing.ts**: Swiss railway pricing data and utility functions - acts as the single source of truth for all Swiss railway pricing
- **translations.ts**: Multi-language support (English, German, French, Italian, Romansh) with translation utilities
- **links.ts**: Links to SBB in the language of the user
- **components/**: `AmountInput.tsx` (number field for Swiss number formats) and `Faq.tsx` (texts in `faqContent.ts`)
- **utils/**: Small helpers, such as dates, colour schemes, and reading amounts and SBB PDF receipts
- **Visitors.tsx**: Visitor guide at `/visitors`, with its own prices (`visitorPasses.ts`) and texts (`visitorTranslations.ts`)

### Data Flow
The application follows a centralized pricing model:
1. All Swiss railway pricing data is stored in `pricing.ts` with type-safe interfaces
2. `calculationUtils.ts` calculates all options from the user inputs and these prices (`calculateFareOptions`)
3. `App.tsx` collects the inputs, calls the calculation and adds the names of the options in the language of the user
4. Results are displayed with color-coded comparison showing percentage-based cost differences

### Key Features
- **Route-based calculation**: Users can input multiple travel routes with frequency and costs
- **Direct cost input**: Alternative input method for users who know their annual travel costs
- **Multi-language support**: Full localization for Switzerland's official languages
- **Subscription comparison**: Compares No Subscription, Halbtax, Halbtax Plus variants, GA Night and GA options, and Streckenabos for some routes together with the cheapest of these (but the GA) for all other travel
- **Dynamic pricing**: Supports different age groups, travel classes, and customer types (new vs. loyalty pricing)

## Development Commands

```bash
# Start development server
npm start

# Run tests
npm test

# Build for production
npm run build

# Check the types (there is no npm script for it, and no linter)
npx tsc --noEmit
```

## ⚠️ IMPORTANT BUILD RULE
**DO NOT run `npm run build` or `npm start` unless explicitly asked by the user**
- The user is already manually testing the application
- Do not waste time suggesting or running build/start commands
- Only run build commands when the user specifically requests it

## Git Commit Guidelines

**CRITICAL**: This section is repeated at the top of this file for emphasis. When creating git commits:
- ❌ NEVER mention Claude, AI, or make Claude/AI a co-author
- ❌ NO "Generated with Claude Code"
- ❌ NO "Co-Authored-By: Claude" 
- ✅ Write clean, professional commit messages without any AI attribution
- ✅ Follow conventional commit format: `type: description`

## User Preferences

**Auto-accept changes**: The user prefers to auto-accept file changes and edits without confirmation prompts.

## Code Architecture Notes

### State Management
- Uses React hooks (useState, useEffect, useCallback) for state management
- No external state management library - all state of the calculator is local to `App.tsx`. Only `AmountInput` keeps what the user is typing
- Key state includes: routes, age group, travel class, input mode, language preferences

### Pricing Logic
- All pricing calculations happen in `calculationUtils.ts` using prices and utility functions from `pricing.ts`. `App.tsx` only shows the results, so take amounts from there instead of calculating them again
- Supports complex Halbtax Plus calculations with reload logic and refunds of unused deposits
- The GA is the cheapest of the annual one, the one with monthly payment, the annual one that is cancelled early, and GAs for one month. It can end before a route does, and travel after it is paid with tickets, with or without a Halbtax. All routes count as starting together
- Age group mapping from user-friendly categories to internal pricing categories

### Styling
- Uses Tailwind CSS for styling
- Color-coded route cards with unique color schemes per route
- Percentage-based color coding for subscription option comparison (green = best, red = most expensive)

### Type Safety
- Full TypeScript implementation with strict mode enabled
- Shared types for age groups and pricing structures in `pricing.ts`, and for inputs and results in `calculationUtils.ts`
- Type-safe translation system with parameterized strings

## Important Implementation Details

### Halbtax Plus Logic
The application implements complex Halbtax Plus calculations:
- Initial credit usage calculation
- Automatic reload logic when usage exceeds credit
- The last reload costs what is used of it, up to the package price: the deposit is used before the bonus, and the rest of the deposit is refunded (T658)
- Toggle between reload mode and regular Halbtax ticket mode for remaining costs

### Color Scheme System
Dynamic color assignment for routes using predefined color schemes that rotate based on route index, ensuring visual distinction between multiple routes.

### Multi-language Translation System
- Parameter-based translation system supporting dynamic values
- Consistent terminology across all Swiss languages
- Context-aware translations for complex pricing scenarios