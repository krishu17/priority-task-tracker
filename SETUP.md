# Priority Task Tracker — Firebase Setup

## 1. Enable Google Sign-In
Firebase Console → your project (`todotracker-7d214`) → **Authentication** → **Sign-in method** → enable **Google** → set a support email → Save.

## 2. Add authorized domains
Authentication → Settings → **Authorized domains** → add the domain(s) you'll host this on (e.g. `localhost` is already there by default; add your production domain, e.g. `yourdomain.com` or `yourproject.web.app` if using Firebase Hosting).

## 3. Create Firestore database (production mode)
Firestore Database → **Create database** → choose **Production mode** → pick a region.

## 4. Publish security rules
Firestore Database → **Rules** tab → paste the contents of `firestore.rules` (in this folder) → **Publish**.

These rules enforce:
- Each signed-in user can only read/write **their own** tasks.
- `agenticexpert17@gmail.com` (superadmin) can read **all** tasks across all users, and can update **any** task's priority.
- A regular user cannot fake another user's `ownerUid` when creating a task, and cannot reassign a task to someone else.
- The `users` collection stores a small profile doc per user (name/email/photo) so the superadmin's "Viewing" dropdown can list everyone; only the owner (or superadmin) can read a given profile.

## 5. Run the app
This is a static site (`index.html`, `style.css`, `app.js`) — no build step. Since Google Sign-In popups require `http(s)`, don't open `index.html` via `file://`. Serve it locally, e.g.:

```bash
npx serve .
# or
python -m http.server 8000
```

Then visit `http://localhost:PORT`. Make sure that host (e.g. `localhost`) is in the Authorized domains list from step 2.

## 6. Firestore indexes
The app queries `tasks` where `ownerUid == X` ordered by `createdAt desc`, and (for superadmin "All Users" view) all `tasks` ordered by `createdAt desc`. The first time you run each query, Firestore may show a console error with a link to auto-create the required composite index — click it, or it may not be needed since `ownerUid` equality + `createdAt` order is often a single-field-friendly query. If you see a "requires an index" error, click the link in the browser console to create it in one click.

## How the superadmin flow works
- Sign in as `agenticexpert17@gmail.com` → the app detects this email client-side (`app.js`) and also the **security rules enforce it server-side** (rules check `request.auth.token.email`), so this cannot be spoofed by a client-side hack.
- The superadmin sees a **"Viewing" dropdown** in the top bar to pick "All Users" or a specific user, and can change any task's priority inline from the task list.
