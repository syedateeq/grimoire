# CP Tracker

A minimal, responsive static web app for tracking your 300-question Competitive Programming and DSA roadmap.

## Features

- **Dashboard**: Dynamic total, solved, unsolved, completion percentage, progress bar, current streak, and longest streak.
- **365-Day Activity Heatmap**: GitHub-style daily contribution calendar using local dates (`YYYY-MM-DD`).
- **15 Collapsible Topics**: Topic-level solved count, completion percentage, mini progress bar, and expand/collapse controls.
- **Search & Filters**: Search by question title, `#`, or pattern; filter by topic, platform, difficulty, solved status, or flagged duplicates.
- **Duplicate Flagging**: Preserves all 300 entries (including repeated problems across topics) and flags duplicates for review.
- **Local Persistence**: Saves progress and theme preference in `localStorage` with zero backend required.
- **Export / Import / Reset**: Export or restore progress as JSON, or reset with confirmation.
- **Light & Dark Mode**: Inspired by Linear and Vercel.

## Project Structure

- `index.html` — Page layout and semantic structure
- `styles.css` — Light/dark theme tokens and responsive styles
- `data/questions.js` — All 15 topics and 300 questions
- `app.js` — Dashboard, heatmap, streak calculation, filters, and `localStorage` persistence

## Adding Direct URLs or Difficulty Labels

The 300 questions in `data/questions.js` are populated directly from the provided PDF roadmap. Because the PDF text export does not include embedded hyperlink targets or difficulty labels, `url` and `difficulty` are set to `null` rather than fabricated.

To add a problem URL or difficulty (`"Easy"`, `"Medium"`, `"Hard"`), edit the entry in `data/questions.js`:

```js
{ id: 1, topicId: 1, title: "Missing Number", pattern: "Sum / XOR", platform: "CSES", difficulty: "Easy", url: "https://cses.fi/problemset/task/1083" }
```

## Running Locally

Because this is a pure static site with no build step, you can:

1. Open `index.html` directly in your browser, or
2. Serve it with any static server:
   ```bash
   npx serve .
   ```
   or
   ```bash
   python -m http.server 8080
   ```

## Deploying to Vercel or Netlify

### Vercel
1. Push this folder to a GitHub/GitLab/Bitbucket repository (or install the Vercel CLI: `npm i -g vercel`).
2. Import the repository in Vercel with **Framework Preset: Other** and leave **Build Command** empty and **Output Directory** as `.` (root).
   - Or run `vercel --prod` from the project directory.

### Netlify
1. Drag and drop the project folder into [Netlify Drop](https://app.netlify.com/drop), or connect your Git repository.
2. Leave **Build command** empty and set **Publish directory** to `.` (root).
