# ZeroWaste Consumer – központi adatfogadás és intézményi szinkron

## Mit tud a csomag?

A GitHub Pages továbbra is csak a fogyasztói kérdőívet szolgálja ki. A háttérben a `submit-response` Supabase Edge Function fogadja az űrlapokat; a `read-responses` Function token alapján, intézményre korlátozott összesítéseket ad a közétkeztetőnek, és külön kutatói jogosultság esetén exportálható rekordokat biztosít az R Shiny számára. Az adatbázis séma RLS-t használ, az Edge Function titkos kulcsa soha nem szerepel a nyilvános frontendben. A Consumer nem állítja, hogy beküldött adatot, amíg a szerver nem igazolja.

## Első üzembe helyezés

1. Hozz létre egy saját Supabase projektet **EU régióban** (pl. Frankfurt). Mielőtt tényleges gyermekadatot gyűjtesz, ellenőrizd az intézményi engedélyeket, a kutatásetikai feltételeket, adatkezelési dokumentumokat, szolgáltatói feltételeket és az adattárolási jogalapot.
2. A Supabase Dashboard SQL Editor felületén futtasd a `supabase/migrations/202612130001_consumer_cloud.sql` fájlt. Nincsenek előre engedélyezett intézmények.
3. Telepítsd a két Edge Functiont a Supabase CLI-vel: `supabase login`, `supabase link --project-ref PROJEKT_REF`, `supabase functions deploy submit-response --no-verify-jwt`, `supabase functions deploy read-responses --no-verify-jwt`. A függvénykód a `supabase/functions/` alatt található.
4. Állítsd be a Supabase Functions secrets mezőit: `ZW_ALLOWED_ORIGINS=https://boncsibalazs.github.io`, `ZW_TURNSTILE_SECRET=...` (Cloudflare Turnstile secret), valamint a projekt saját szerveroldali API titkát `SUPABASE_SECRET_KEY=...` vagy átmenetileg `SUPABASE_SERVICE_ROLE_KEY=...`. `SUPABASE_URL` rendszerint automatikusan rendelkezésre áll, ellenőrizd. **Soha ne tölts fel titkos kulcsot GitHubra!**
5. A Cloudflare Turnstile-ben regisztráld a `boncsibalazs.github.io` domaint, és másold ki a **publikus** site keyt. A GitHub `consumer/config.js` fájljában add meg a `apiUrl` értéket (`https://PROJEKT.supabase.co/functions/v1/submit-response`) és a `turnstileSiteKey`-t. Az online beküldés csak mindkettővel aktiválódik. A backend ellenőrzés hiányában zárva marad.
6. Intézményt a SQL Editorban aktiválj. Példa: `insert into public.zw_institutions(id,name,active,collection_enabled) values ('iskola1','Iskola 1',true,true) on conflict(id) do update set active=true,collection_enabled=true;` **Éles intézménynévvel és megfelelő engedélyekkel** használd. A frontend intézménylistáját azonos ID-val kell módosítani a `catalog.js`-ben.
7. Adj létre két véletlenszerű belépési tokent (`openssl rand -hex 32`): egy `role='staff'`, `institution_id='iskola1'` token a konyha saját összesített adataihoz; és egy **külön** `role='research'`, `institution_id=null` token a kutatói egyedi CSV exporthoz. A SQL sémában látható példa szerint kizárólag a tokenek SHA-256 lenyomatát tárold `zw_staff_tokens` táblában. A titkos tokeneket jelszókezelőben tárold, ne GitHubon.
8. Az R Shiny oldalon a helyi `.Renviron` fájlban (nem GitHubon) add meg a `ZW_CONSUMER_READ_URL=https://PROJEKT.supabase.co/functions/v1/read-responses`, `ZW_CONSUMER_STAFF_TOKEN=...` értékeket, illetve a kutatói exporthoz `ZW_CONSUMER_RESEARCH_TOKEN=...`. A közétkeztető a `staff-dashboard/app.R` felületen csak aggregátumokat láthat. Az `R/zw_consumer_sync.R` a jogosult kutatónak CSV-ket készít az R feldolgozáshoz.
9. Végezz legalább 5-10 **mesterséges tesztkitöltést**; ellenőrizd az intézményi izolációt, a CATA/JAR mezőket, az ismételt beküldés duplikációszűrését és a hibás hálózat kezelését. Ezután töröld a tesztadatokat, és csak jóváhagyás után indíts éles adatgyűjtést.

## Biztonsági működés

- A GitHub Pages publikus. A `consumer/config.js`-ben **tilos** a Supabase secret/service-role kulcs vagy kutatói token.
- Az anonim alapmód nem tartalmaz tartós résztvevő-azonosítót. A követéses mód **alapból kikapcsolt** és kizárólag jóváhagyott kutatásban engedélyezhető (frontend `followupEnabled` és adatbázis intézményi `followup_enabled`).
- A fogyasztói nyers rekordokat nem lehet nyilvánosan lekérdezni. A konyha a saját intézményében is csak legalább öt érvényes értékelésből számított összesítéseket lát; a kutatói exporthoz külön token kell.
- A nyilvános adatbeküldést Turnstile ellenőrzés védi. Ez nem akadályoz meg minden visszaélést vagy dupla kitöltést; kiterjedt telepítéshez kötelező a további terheléskorlátozás, monitorozás és jogosultsági teszt. A titkos kulcsok kezelését és hozzáférését rendszeresen vizsgáld felül.
- A tárolási és törlési szabályokat a helyi adatvédelmi és kutatási protokoll szerint kell kialakítani. Az itt adott szoftver **telepíthető pilot**, nem automatikusan engedélyezett gyermekadat-gyűjtő rendszer.

## Korlátok

- Ebben a csomagban nincs Supabase projektazonosító vagy szerverkulcs, ezért a felhőmentés **csak a fenti beállítások után működik**.
- A jelenlegi döntéstámogató régi Excel-importja nem képes magától felismerni az új CSV-ket; az R-szinkron külön exportot készít. A közétkeztető az új `staff-dashboard/app.R` Shiny nézetben azonnal látja az aggregátumokat. A teljes integrált DSS-re átvezetés külön adatmodell-frissítés.
- Internet nélkül a kitöltésből csak a képernyőn élő űrlap marad meg; beküldési sor és tartós offline szinkron nincs még. Sikertelen hálózati beküldéskor a felület nem jelez hamis sikert.
