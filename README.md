# CoinBridge – Currency Converter (HTML, CSS, JavaScript)

npm ની જરૂર નથી. `index.html` ને browser માં ખોલો (double-click, અથવા PowerShell માં `start index.html`). Live rates માટે internet જોઈએ.

## Features
- INR, USD, EUR, CAD (અને GBP, AED, AUD, SGD, JPY, CHF)
- **Live rates**: Frankfurter API (`https://api.frankfurter.dev/v2/rates`), free, API key ની જરૂર નથી
- Rates 1 કલાક માટે browser માં save થાય છે; internet ન હોય તો છેલ્લા saved rates વપરાય છે ("Saved rates" દેખાય)
- Search વાળા currency dropdowns, swap button, quick amounts (1, 10, 100…)
- Result count-up animation સાથે, બંને દિશાનો rate, copy button
- 7 / 30 / 90 દિવસનો trend chart (hover કરીને કોઈ પણ દિવસનો rate જુઓ), high/low અને % change
- "Other currencies" grid: એક જ amount બધી currencies માં; card પર click કરો એટલે એ currency પસંદ થાય
- INR માં Indian format (₹1,59,666.91)

## API
```
GET https://api.frankfurter.dev/v2/rates?base=USD&quotes=INR,EUR,CAD
→ [{ "date": "...", "base": "USD", "quote": "INR", "rate": 88.2 }, ...]
```
આ mid-market reference rates છે; bank કે card પોતાનો margin ઉમેરે છે.
