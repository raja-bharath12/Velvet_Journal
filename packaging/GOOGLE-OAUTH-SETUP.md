# Connecting Velvet Journal to a Real Google Account (OAuth 2.0 + PKCE)

Velvet Journal uses standard **Google OAuth 2.0 Authorization Code Flow with PKCE (`S256`)**, single-use cryptographic `state` CSRF protection, `email_verified` verification, and immutable `google_sub` subject matching (never blindly merging accounts by email). Only minimal read-only identity scopes are requested: `openid email profile`.

## 5-Minute Setup (Free)

1. Go to **Google Cloud Console** → **APIs & Services** → **Credentials** (create a free project if you don't have one).
2. Configure the **OAuth consent screen**:
   - Choose **External** (or Internal for Workspace).
   - App name: **Velvet Journal**.
   - Scopes: `openid`, `email`, `profile` (no sensitive scopes needed!).
   - Under **Test users**, add your own Gmail address (while app is in Testing mode).
3. Go to **Credentials** → **Create Credentials** → **OAuth client ID**:
   - Application type: **Web application**
   - Name: `Velvet Journal Local`
   - **Authorized JavaScript origins**:
     - `http://localhost:3456`
   - **Authorized redirect URIs**:
     - `http://localhost:3456/api/auth/google/callback`
   *(When deploying publicly over HTTPS, also add your real domain, e.g. `https://diary.yourdomain.com/api/auth/google/callback`.)*
4. Copy the generated **Client ID** and **Client Secret**.
5. In `c:\$websites\Diary`, copy `.env.example` to `.env` and fill in:
   ```env
   GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=your-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:3456/api/auth/google/callback
   APP_PUBLIC_URL=http://localhost:3456
   ```
   > **Security tip:** Never share or commit `.env` (it is already in `.gitignore`).
6. Restart the Velvet Journal server (`npm start`).
7. Open **http://localhost:3456** (use `localhost`, matching the redirect URI so cookies stay aligned):
   - On the **Sign in** screen, click **Continue with Google**.
   - Or inside the app, open **Settings → Profile → Connected accounts → Link**.

## Security Protections Implemented
- **PKCE (`S256`)** — Prevents authorization code interception attacks.
- **Single-use SQLite `oauth_states`** (10-min TTL) — Blocks CSRF and replay attacks even across server restarts.
- **Immutable `google_sub` unique index** — Prevents account takeover via recycled/unverified emails.
- **No silent merge onto existing password accounts** — Users must sign in with their password first and explicitly click **Link Google**.
- **Lockout prevention on Unlink** — Blocks unlinking Google if it is the user's only sign-in method (no password and non-guest).
- **Audit trail** — `GOOGLE_LINKED`, `GOOGLE_UNLINKED`, `REGISTER_GOOGLE`, and `LOGIN_GOOGLE` events are logged in **Settings → Security → Security audit log**.
