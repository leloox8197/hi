# DoH cloud con NRD auto-aggiornato (gratuito)

Questo Worker Cloudflare fa da **DNS-over-HTTPS** per l’iPad:

1. blocca i domini appena registrati (Hagezi NRD) con connotazione adult/cam;
2. inoltra tutto il resto a **Control D Family** (NSFW, gambling, malware, proxy/VPN/DoH, no log, nessun limite di query);
3. il bloom filter NRD viene **aggiornato da GitHub Actions ogni 6 ore**, senza PC sempre acceso.

Dopo la prima installazione del profilo, **non devi più ricollegare l’iPad** né aggiornare liste a mano.

## Limiti gratuiti (più che sufficienti per un iPad)

- Cloudflare Workers: 100.000 richieste/giorno.
- Cloudflare KV: 1 GB storage, 100.000 read/giorno, 1.000 write/giorno.
- GitHub Actions: 2.000 minuti/mese (il job dura pochi secondi).

## Deploy (una volta sola)

Serve un account Cloudflare gratuito e un account GitHub gratuito.

```bash
cd ~/ipad-supervision/cloudflare-worker
npx wrangler login
npx wrangler kv namespace create NRD_BLOOM
```

Wrangler stamperà un ID: incollalo in `wrangler.toml` al posto di `REPLACE_WITH_KV_ID`.

```bash
npx wrangler deploy
```

Segnati l’URL stampato, del tipo:

```
https://ipad-nrd-filter.<tuo-account>.workers.dev
```

Test:

```bash
curl https://ipad-nrd-filter.<tuo-account>.workers.dev/health
curl 'https://ipad-nrd-filter.<tuo-account>.workers.dev/check?name=sex69porno.com'
```

Il secondo deve rispondere `"blocked": true` (dopo il primo aggiornamento del bloom).

## Aggiornamento automatico del bloom

1. Crea un repository GitHub e carica questa cartella (incluso `.github/workflows/update-bloom.yml`).
2. In GitHub → Settings → Secrets and variables → Actions, aggiungi:
   - `CLOUDFLARE_API_TOKEN` (token con permessi Workers Scripts:Edit e Workers KV Storage:Edit);
   - `CLOUDFLARE_ACCOUNT_ID` (vedi `https://dash.cloudflare.com/` → Account ID).
3. Il workflow `Aggiorna bloom NRD` girerà ogni 6 ore; puoi anche lanciarlo a mano con `workflow_dispatch`.

Per caricare il bloom subito, senza attendere:

```bash
python build_bloom.py
npx wrangler kv key put bloom --binding NRD_BLOOM --path nrd_bloom.b64
```

## Puntare l’iPad al Worker (una volta sola)

```bash
cd ~/ipad-supervision
source .venv/bin/activate
DOH_URL='https://ipad-nrd-filter.<tuo-account>.workers.dev/dns-query' python make_profile.py
python remove_profile.py
pymobiledevice3 profile install --keybag keybag.pem cleanbrowsing_blocco.mobileconfig
```

L’iPad deve essere **sbloccato** durante l’installazione. Dopo questo passaggio il profilo punta al Worker e non va più toccato: il bloom si aggiorna lato cloud.

Nota: nel profilo restano anche gli IP di Control D come fallback. Se il Worker è temporaneamente down, iOS potrebbe usare il fallback in chiaro: il filtro NSFW/gambling resta, ma il blocco NRD no. È il compromesso per evitare di restare senza DNS.

## Verifica finale

- `curl .../check?name=gooned.app` → `false` (gooned.app non è un NRD; è bloccato dalla `DenyListURLs` dell’iPad).
- `curl .../check?name=<un dominio presente in nrd_denylist.txt>` → `true`.
- Sull’iPad: Safari → `archive.org`, `example.xxx`, `gooned.app` → pagina di blocco.
