# Plan -5 kg • Aplikacja PWA

Lekka aplikacja mobilna (PWA) wspierająca redukcję 5 kg w modelu hybrydowym z darmowym **Fitatu**.

## Jak uruchomić na telefonie (najprościej – 30 sekund)
1. Wejdź na [app.netlify.com/drop](https://app.netlify.com/drop) na komputerze.
2. Przeciągnij cały folder `Apka do dietki` w okno przeglądarki.
3. Otrzymasz link `https://...netlify.app` – otwórz go na telefonie:
   - **Android (Chrome):** menu `⋮` → **Dodaj do ekranu głównego** / **Zainstaluj aplikację**.
   - **iPhone (Safari):** przycisk Udostępnij (`↑`) → **Do ekranu początkowego**.
4. Aplikacja działa jak normalna apka na telefonie, **również offline**, a dane zapisują się w pamięci telefonu (w Ustawieniach masz eksport/import kopii zapasowej JSON).

## Jak uruchomić lokalnie na komputerze
W folderze projektu uruchom w terminalu:
```powershell
python -m http.server 8080
```
Następnie otwórz w przeglądarce: `http://localhost:8080`.
