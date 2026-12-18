# Evergreen Econ — Top menu + Transaction history

## What changed

- **Fancy menu button** (top-right) on Home, Bank, Requests, Gov, and History
- Bottom nav removed — Bank, Requests, Gov, Log out live in the slide-in menu
- New **Transaction history** page (`/history`) with your recent ledger activity
- Recent activity block removed from the home page (open it from the menu instead)

## Files in this zip

```
app/components/TopMenu.tsx   ← new (menu button + drawer)
app/history/page.tsx         ← new (transaction history)
app/page.tsx                 ← home (menu in header, no bottom nav, no recent list)
app/bank/page.tsx            ← uses TopMenu
app/requests/page.tsx        ← uses TopMenu
app/gov/page.tsx             ← uses TopMenu
```

## How to apply (unzip + push)

### Option A — On your machine (recommended)

```bash
# 1. Go to your repo
cd path/to/evergreen-econ

# 2. Unzip the patch on top of the repo (overwrites the listed files only)
unzip -o evergreen-econ-menu-patch.zip

# 3. Review
git status
git diff

# 4. Commit and push
git add app/components/TopMenu.tsx app/history app/page.tsx app/bank/page.tsx app/requests/page.tsx app/gov/page.tsx
git commit -m "Add top menu drawer and transaction history page"
git push origin main
```

Vercel will redeploy from `main` automatically.

### Option B — From GitHub Codespaces / cloud shell

Same commands after uploading the zip into the repo root.

## Notes

- Old `app/components/Nav.tsx` is left in the repo but no longer imported. You can delete it later if you want.
- Menu respects staff / restricted: Gov only for staff, Requests hidden for saplings.
- History shows the last 50 ledger rows (home used to show 15).
