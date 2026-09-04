# KêDễ AI

**KêDễ AI** is a Vietnamese AI-powered accounting and tax support application for household businesses (Hộ kinh doanh). It automates data extraction from documents using Gemini AI, manages inventory, and helps businesses keep accurate accounting books in compliance with local regulations.

## Features

- **Document Extraction (OCR & NLP)**: Uses Google Gemini AI (gemini-2.5-flash) to extract transaction date, document number, description, transaction type, payment method, amount, and partner details from invoices, receipts, and bank transfer screenshots.
- **Strict Data Validation**: Calendar-accurate date validation, deterministic amount parsing, and Firebase security rules.
- **Inventory Management**: Track stock levels, input/output moves, and combo recipes. Automatically updates stock based on generated documents.
- **Duplicate Detection**: Calculates SHA-256 fingerprint of documents to prevent duplicates.
- **CSV Export**: Export data safely for Excel usage, with proper escaping for Vietnamese characters.
- **Secure Architecture**: Server-side extraction with Google Cloud ADC authentication, API rate-limiting, robust Firestore rules with object validation.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS.
- **Backend**: Express server running on Node.js.
- **Database**: Firebase Firestore.
- **AI Engine**: Google Gemini API.
- **Authentication**: Firebase Authentication.

## Running Locally

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Environment Variables**
   Create a `.env` file with the following variables:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   
   GEMINI_API_KEY=...
   FIREBASE_PROJECT_ID=...
   ```

3. **Start Development Server**
   ```bash
   npm run dev
   ```

## Production Build

```bash
npm run build
npm start
```

## Testing

Run the automated test suite:
```bash
npm test
```

Run static analysis:
```bash
npm run lint
```
