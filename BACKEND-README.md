# Resell Intelligence API

Node 20 backend for the Resell Intelligence PWA.

## Deploy on Render
- Runtime: Node
- Build command: (empty)
- Start command: npm start
- Region: Frankfurt
- Health check: /api/health

## Required secret
Set OPENAI_API_KEY in Render Environment to enable image analysis. The API key must never be placed in the browser or committed to GitHub.
Optional OPENAI_MODEL defaults to gpt-4.1-mini.
Optional ALLOWED_ORIGIN restricts browser CORS.

## Important Vinted limitation
Vinted's current Terms prohibit external bots, scraping, crawling and screen-scraping unless expressly authorised. Its Pro Integrations API is allowlisted and is not a public marketplace-search API. This service therefore does not fetch or scrape Vinted listings. The user must provide listing photos to the AI analysis endpoint. No Vinted-only resale estimate is returned unless verified Vinted Italy comparables are provided by an authorised source.
