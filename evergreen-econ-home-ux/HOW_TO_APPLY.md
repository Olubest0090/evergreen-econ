# Home: timezone greeting + market prices

## Changes

1. **Greeting by local time** — replaces “Welcome back” with:
   - Good morning (5:00–11:59)
   - Good afternoon (12:00–16:59)
   - Good evening (17:00–20:59)
   - Good night (21:00–4:59)  
   Uses **the device timezone** (Nigeria morning ≠ Canada evening).

2. **Market prices card** on the home page — P&W daily average trade prices for every resource (food, coal, oil, …), with the price date when available.

## Files

```
app/components/Greeting.tsx   ← new (client, local hour)
app/page.tsx                  ← uses Greeting + market card
```

## Apply

```bash
cd ~/evergreen-econ

unzip -o evergreen-econ-home-ux.zip

cp evergreen-econ-home-ux/app/components/Greeting.tsx app/components/
cp evergreen-econ-home-ux/app/page.tsx app/

git add app/components/Greeting.tsx app/page.tsx
git commit -m "Home: timezone greeting and P&W average market prices"
git push origin main
```
