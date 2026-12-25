# Gov menu: Home + gov tabs only

## What this does

When you are on **Gov** (`/gov`, `/gov/disburse`, `/gov/send`, etc.):

- The slide-out menu shows **only Home** plus every item that used to be in the **top pill row**:
  Overview, Requests, Withdrawals, Members, Import, Grants, Audit, Warchest, Roles, Log, Offshore, Disburse, Send, and Security (owners).
- The horizontal tab strip on the gov page is removed (tabs live in the menu).
- Tabs use `?tab=overview` style URLs so the menu can switch them.

Everywhere else the menu is unchanged (Home, Bank, Requests, Gov, Transaction history, Log out).

## Files

```
app/components/TopMenu.tsx   ← gov-aware menu
app/gov/GovClient.tsx        ← tabs from URL, no top pills
app/gov/page.tsx             ← passes owner to TopMenu
```

## Apply

You are already in `~/evergreen-econ`. Put the zip in that folder, then:

```bash
cd ~/evergreen-econ

# unzip (overwrites only these files)
unzip -o evergreen-econ-gov-menu.zip

# if it extracted into a subfolder:
cp -r evergreen-econ-gov-menu/app/components/TopMenu.tsx app/components/
cp -r evergreen-econ-gov-menu/app/gov/GovClient.tsx app/gov/
cp -r evergreen-econ-gov-menu/app/gov/page.tsx app/gov/

git add app/components/TopMenu.tsx app/gov/GovClient.tsx app/gov/page.tsx
git commit -m "Gov menu: Home + gov tabs only; remove top pill row"
git push origin main
```
