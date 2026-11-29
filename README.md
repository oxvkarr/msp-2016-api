# MSP 2016 — wersja online (Render + MongoDB Atlas + Cloudflare R2)

Kod serwera z Twojej instalacji lokalnej, przerobiony na tryb PaaS. Prywatny użytek.

## Co się zmieniło względem wersji lokalnej
- `MSP2016_HTTP_ONLY=1` (ustawione w `render.yaml`): tylko HTTP na `PORT`, bez XMPP/RTMP/serwera polityki/self-signed TLS.
- Zasoby (`public/`, ok. 270 MB) są czytane z **prywatnego** bucketu R2 przez Worker z tokenem (`server/r2-assets.js`, `r2-worker/`).
- `MONGO_URL` jest wymagany; bez działającej bazy proces kończy się błędem. Hasło nie trafia do logów.
- `/api/health` (żywotność) i `/api/ready` (503, gdy baza nie działa).
- Nieobsłużone endpointy zwracają **404** i są logowane (wcześniej: fałszywe `200 {"status":"stub"}`; stary tryb: `MSP2016_STUB_UNKNOWN=1`).
- Konsola admina wyłączona na PaaS (`ADMIN_CONSOLE_ENABLED=1`, aby włączyć).
- `client-online/`: klient z `remote.json` — bez lokalnego serwera i bazy, z komunikatem „brak połączenia”.

## Wdrożenie
1. **Atlas:** użytkownik `readWrite` na `msp_2016`, Network Access `0.0.0.0/0` (darmowy Render nie ma stałego IP).
2. **Migracja bazy** (opcjonalnie, jeśli chcesz zachować konta i katalogi z wersji lokalnej). Zainstaluj MongoDB Database Tools, uruchom lokalny `mongod.exe` z `engine\mongodb`, potem:
   `mongodump --uri="mongodb://127.0.0.1:27017/msp2016" --out dump`
   `mongorestore --uri="<ATLAS_URI>" --nsFrom="msp2016.*" --nsTo="msp_2016.*" dump`
   Przed restore przejrzyj kolekcje (`mongosh`) i pomiń sesje/tickety (`--excludeCollection=<nazwa>`).
   Zmień hasła kont przejętych z wersji lokalnej (`tools/reset-password.js`).
3. **R2:** bucket `msp-assets` zostaje PRYWATNY (wyłącz publiczny `r2.dev`).
   `cd r2-worker && wrangler deploy && wrangler secret put ASSET_TOKEN`
   Upload (jednorazowo, `copy` + `--size-only` nie wysyła ponownie istniejących plików):
   `rclone copy MSP2016\app\public r2:msp-assets --size-only --transfers 16 --exclude "backgrounds/snapshots/**"`
4. **Render:** New → Blueprint z tego repo. Ustaw `MONGO_URL`, `MSP2016_BASE_URL`, `R2_ASSET_BASE_URL` (adres Workera), `R2_ASSET_TOKEN`.
5. **Klient:** skopiuj `client-online/resources/app/{main.js,remote.js,remote.json}` do `MSP2016\client\resources\app\`, wpisz `remoteUrl` w `remote.json`, uruchamiaj `Start-MSP2016-Online.cmd`.

## Ograniczenia (ważne)
- **Czat i pokoje wieloosobowe używają TCP** (XMPP 5222, RTMP 1935, polityka 843). Render ich publicznie nie udostępnia. Wymagają drugiego wdrożenia tego samego kodu w trybie pełnym na hoście z TCP (VPS/Fly.io) z tym samym `MONGO_URL`. **Nie zrobione ani nie przetestowane.**
- Funkcje czytające lokalne pliki (`public/swf/bonsters`, news, snapshoty teł) nie działają na Renderze (katalogu nie ma); katalogi animacji/muzyki są w bazie.
- Nie testowano: realnego Atlasa, R2, Rendera, klienta Flash.
