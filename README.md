# DoH cloud su Netlify (gratuito, HTTPS immediato)

Sostituisce Cloudflare Workers (certificato non provisionato) e Deno Deploy (iscrizioni chiuse).

- URL: `https://<nome-site>.netlify.app/dns-query`
- Blocca i NRD adult/cam con un bloom filter salvato in **Netlify Blobs**.
- Inoltra il resto a **Control D Family**.
- GitHub Actions aggiorna il bloom ogni 6 ore via `/admin/update`.

Nessun PC sempre acceso; dopo la prima installazione l’iPad non va più toccato.

## 1. Account e token Netlify

1. Crea un account gratuito su https://app.netlify.com
2. Vai su https://app.netlify.com/user/applications → **New access token** (con permessi sufficienti per site, env e deploy).
3. Salva il token in un file locale (non incollarlo in chat):

```bash
cat > ~/.netlify_token <<'EOF'
IL_TUO_TOKEN
EOF
chmod 600 ~/.netlify_token
```

## 2. Creare il sito

```bash
cd ~/ipad-supervision/netlify
TOKEN=$(cat ~/.netlify_token)
npx netlify-cli sites:create --name ipad-nrd-filter-<qualcosa> --auth "$TOKEN" --json
```

Segnati `id` e `url` stampati (tipo `https://ipad-nrd-filter-xxxx.netlify.app`).

## 3. Impostare ADMIN_TOKEN

Genera un segreto per l’aggiornamento del bloom:

```bash
openssl rand -hex 16
```

Impostalo come variabile d’ambiente della Function:

```bash
TOKEN=$(cat ~/.netlify_token)
npx netlify-cli env:set ADMIN_TOKEN <VALORE> --site <SITE_ID> --auth "$TOKEN" --scope functions --force
```

## 4. Deploy

```bash
cd ~/ipad-supervision/netlify
TOKEN=$(cat ~/.netlify_token)
npx netlify-cli deploy --prod --site <SITE_ID> --auth "$TOKEN"
```

Test:

```bash
curl https://<site>.netlify.app/health
curl 'https://<site>.netlify.app/check?name=sex69porno.com'
curl 'https://<site>.netlify.app/check?name=gooned.app'
```

## 5. GitHub Actions

Crea un repository GitHub e carica questa cartella (include `build_bloom.py` e `.github/workflows/update-bloom.yml`).

Secret del repository:

- `NETLIFY_URL` = `https://<site>.netlify.app`
- `ADMIN_TOKEN` = il valore generato al punto 3

Lancia una volta il workflow a mano per caricare il bloom.

## 6. Puntare l’iPad (una volta sola)

```bash
cd ~/ipad-supervision
source .venv/bin/activate
DOH_URL='https://<site>.netlify.app/dns-query' python make_profile.py
python remove_profile.py
pymobiledevice3 profile install --keybag keybag.pem cleanbrowsing_blocco.mobileconfig
```

L’iPad deve essere sbloccato. Dopo questo non va più toccato.

## Limiti

Il piano gratuito Netlify ha un tetto di crediti: per un singolo iPad (poche centinaia di query DNS al giorno) è ampiamente sufficiente. Se Netlify sospende il sito per inattività, il profilo ha ancora gli IP Control D come fallback (perde solo il blocco NRD).
