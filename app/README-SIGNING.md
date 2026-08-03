# Code Signing — Trading Tracker

## Prehľad

Elektronová aplikácia je podpísaná self-signed kódovým certifikátom. 
Toto zabraňuje Windows SmartScreen varovaniam **po manuálnej inštalácii certifikátu** na testovacom stroji.

## Súbory

| Súbor | Účel | Git |
|-------|------|-----|
| `trading-tracker-cert.pfx` | PKCS12 certifikát + privátny kľúč (chránený heslom) | ❌ gitignored |
| `trading-tracker-cert.cer` | Verejný certifikát (DER) na distribúciu | ✅ v gite |
| `trading-tracker-cert.pem` | Verejný certifikát (PEM) | ✅ v gite |
| `trading-tracker-key.pem` | Privátny kľúč (PEM) | ❌ gitignored |
| `scripts/create-cert.ps1` | PowerShell skript na regeneráciu certifikátu | ✅ v gite |

## Ako nainštalovať certifikát na testovací stroj

### Automaticky (PowerShell ako Administrator):

```powershell
Import-Certificate -FilePath "trading-tracker-cert.cer" -CertStoreLocation "Cert:\CurrentUser\TrustedPublisher"
```

### Manuálne:

1. Dvojklik na `trading-tracker-cert.cer`
2. Klikni na **Install Certificate...**
3. Vyber **Current User** → Next
4. Vyber **Place all certificates in the following store** → Browse
5. Vyber **Trusted Publishers** → OK → Next → Finish

Po inštalácii certifikátu Windows SmartScreen prestane blokovať inštaláciu.

## Ako buildnúť s podpisom

```bash
# Nastav heslo ako env premennú (citlivé, nedávaj do gitu!)
export CSC_KEY_PASSWORD="tradingtracker2026"

# Buildni Electron app
npm run dist
```

## Ako vygenerovať nový certifikát

```bash
# Pomocou OpenSSL (Git Bash):
cd app
openssl genrsa -out trading-tracker-key.pem 2048
openssl req -new -x509 -key trading-tracker-key.pem -out trading-tracker-cert.pem -days 1825 -subj "//CN=Trading Tracker\O=Trading Tracker Team"
openssl pkcs12 -export -out trading-tracker-cert.pfx -inkey trading-tracker-key.pem -in trading-tracker-cert.pem -passout pass:tradingtracker2026
openssl x509 -in trading-tracker-cert.pem -out trading-tracker-cert.cer -outform DER
```

Alebo cez PowerShell:
```powershell
powershell -ExecutionPolicy Bypass -File scripts/create-cert.ps1
```

## Dôležité upozornenie

**Self-signed certifikát NIE JE dôveryhodný** pre verejnú distribúciu. 
SmartScreen na počítačoch bez manuálne nainštalovaného certifikátu bude stále zobrazovať varovanie.

Pre produkčné nasadenie si zakúpte EV Code Signing certifikát od DigiCert, Sectigo, alebo SSL.com.
